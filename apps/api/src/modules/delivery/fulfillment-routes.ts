import type {FastifyInstance} from 'fastify';
import {PickingTasks,InternalTrips} from '@xph/db';
import {pageLimit,requireJson,type FixtureAuthConfig} from '../core/auth-routes.js';
import {D2_UUID,D2_POS,D2_EMPTY,D2_PAGING,d2session,d2schemaObj,d2enumOf} from '../core/compliance-rule-routes.js';
type Q={Params:Record<string,string>;Querystring:Record<string,string>};
const root='/api/v1/delivery/projects/:projectId/warehouses/:warehouseId',pickPath=root+'/pick-tasks',tripPath=root+'/trips';
const p={projectId:D2_UUID,warehouseId:D2_UUID},params=(id=false)=>d2schemaObj(id?{...p,id:D2_UUID}:p,id?['projectId','warehouseId','id']:['projectId','warehouseId']);
const day={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},why=d2enumOf(['ROUTINE','QUANTITY_DIFFERS','SOURCE_CHANGED','ENTRY_WITHDRAWN','OTHER_REVIEW']),ids={type:'array',minItems:1,maxItems:200,items:D2_UUID};
const row=d2schemaObj({position:{type:'integer',minimum:1,maximum:200},layerId:D2_UUID,lotId:D2_UUID,observedQtyE3:{type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'}},['position','layerId','lotId','observedQtyE3']);
export function registerDeliveryFulfillment(app:FastifyInstance,auth:FixtureAuthConfig){
 const pick=new PickingTasks(auth.sessions),trip=new InternalTrips(auth.sessions);
 for(const [svc,kind,base,opts] of [[pick,'pick',pickPath,['people','reservations']],[trip,'dispatch',tripPath,['people','dispatches']]] as const){
  app.get<Q>('/api/v1/delivery/my/'+kind+'-scopes',{exposeHeadRoute:false,schema:{querystring:d2schemaObj({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:{type:'string',minLength:73,maxLength:73}})}},async r=>({...await svc.scopes(d2session(r,auth,false),r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
  app.get<Q>(base,{exposeHeadRoute:false,schema:{params:params(),querystring:D2_PAGING}},async r=>({...await svc.read(d2session(r,auth,false),r.params.projectId!,r.params.warehouseId!,undefined,r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
  app.get<Q>(base+'/:id',{exposeHeadRoute:false,schema:{params:params(true),querystring:D2_EMPTY}},async r=>({...await svc.read(d2session(r,auth,false),r.params.projectId!,r.params.warehouseId!,r.params.id!),requestId:r.id}));
  for(const k of opts)app.get<Q>(base+'/choices/'+k,{exposeHeadRoute:false,schema:{params:params(),querystring:D2_PAGING}},async r=>{
   const a=d2session(r,auth,false),p=r.params.projectId!,h=r.params.warehouseId!,after=r.query.after,n=pageLimit(r.query.limit);
   const value=k==='reservations'?await pick.choices(a,p,h,k,after,n):k==='dispatches'?await trip.choices(a,p,h,k,after,n):kind==='pick'?await pick.choices(a,p,h,'people',after,n):await trip.choices(a,p,h,'people',after,n);return {...value,requestId:r.id};
  });
 }
 for(const [op,path,body] of [
  ['CREATE','',d2schemaObj({reservationId:D2_UUID,expectedReservationVersion:D2_POS,assigneeId:D2_UUID,plannedDay:day},['reservationId','expectedReservationVersion','assigneeId','plannedDay'])],
  ['RECORD','/:id/record',d2schemaObj({expectedVersion:D2_POS,observedAllocations:{type:'array',minItems:1,maxItems:200,items:row},reasonCode:why},['expectedVersion','observedAllocations'])],
  ['REVIEW','/:id/review',d2schemaObj({expectedVersion:D2_POS,reasonCode:why},['expectedVersion'])],
  ['LINK','/:id/link-dispatch',d2schemaObj({expectedVersion:D2_POS,dispatchId:D2_UUID,reasonCode:why},['expectedVersion','dispatchId'])],
  ['CANCEL','/:id/cancel',d2schemaObj({expectedVersion:D2_POS,reasonCode:why},['expectedVersion'])]
 ] as const)app.post<Q>(pickPath+path,{bodyLimit:65536,onRequest:async r=>{requireJson(r);},schema:{params:params(!!path),querystring:D2_EMPTY,body}},async r=>({...await pick.mutate(d2session(r,auth,true),r.params.projectId!,r.params.warehouseId!,op,r.params.id??null,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
 for(const [op,path,body] of [
  ['CREATE','',d2schemaObj({internalAssigneeId:D2_UUID,plannedDay:day,orderedDispatchIds:ids},['internalAssigneeId','plannedDay','orderedDispatchIds'])],
  ['REPLAN','/:id/replan',d2schemaObj({expectedVersion:D2_POS,internalAssigneeId:D2_UUID,orderedDispatchIds:ids,reasonCode:d2enumOf(['ORDER_ADJUSTMENT','INTERNAL_FOLLOWUP_HANDOVER'])},['expectedVersion','internalAssigneeId','orderedDispatchIds','reasonCode'])],
  ['CANCEL','/:id/cancel',d2schemaObj({expectedVersion:D2_POS,reasonCode:d2enumOf(['ENTRY_WITHDRAWN'])},['expectedVersion','reasonCode'])]
 ] as const)app.post<Q>(tripPath+path,{bodyLimit:65536,onRequest:async r=>{requireJson(r);},schema:{params:params(!!path),querystring:D2_EMPTY,body}},async r=>({...await trip.mutate(d2session(r,auth,true),r.params.projectId!,r.params.warehouseId!,op,r.params.id??null,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
}
