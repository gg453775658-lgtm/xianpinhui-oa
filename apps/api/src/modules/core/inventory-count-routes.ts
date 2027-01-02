import type {FastifyInstance} from 'fastify';
import {InventoryCounts} from '@xph/db';
import type {FixtureAuthConfig} from './auth-routes.js';
import {pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_POS,D2_EMPTY,D2_PAGING,d2enumOf,d2schemaObj,d2session} from './compliance-rule-routes.js';
const base='/api/v1/core/projects/:projectId/warehouses/:warehouseId/inventory-count-tasks';
const kinds=['PROCUREMENT','REFUSED_RETURN','SIGNED_RETURN'],reasonCode=d2enumOf(['ROUTINE','COUNT_DIFFERENCE','ENTRY_WITHDRAWN','SOURCE_CHANGED','RECOUNT']);
type Q={Params:Record<string,string>;Querystring:Record<string,string>};
export function registerInventoryCounts(app:FastifyInstance,auth:FixtureAuthConfig){
 const s=new InventoryCounts(auth.sessions),params=(withId=false)=>d2schemaObj(withId?{projectId:D2_UUID,warehouseId:D2_UUID,id:D2_UUID}:{projectId:D2_UUID,warehouseId:D2_UUID},withId?['projectId','warehouseId','id']:['projectId','warehouseId']);
 app.get<Q>('/api/v1/core/my/inventory-count-scopes',{exposeHeadRoute:false,schema:{querystring:d2schemaObj({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:{type:'string',minLength:73,maxLength:73}})}},async r=>({...await s.scopes(d2session(r,auth,false),r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
 app.get<Q>(base,{exposeHeadRoute:false,schema:{params:params(),querystring:D2_PAGING}},async r=>({...await s.read(d2session(r,auth,false),r.params.projectId!,r.params.warehouseId!,undefined,r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
 app.get<Q>(base+'/:id',{exposeHeadRoute:false,schema:{params:params(true),querystring:D2_EMPTY}},async r=>({...await s.read(d2session(r,auth,false),r.params.projectId!,r.params.warehouseId!,r.params.id!),requestId:r.id}));
 app.get<Q>(base+'/choices/:kind',{exposeHeadRoute:false,schema:{params:d2schemaObj({projectId:D2_UUID,warehouseId:D2_UUID,kind:d2enumOf([...kinds,'ASSIGNEES'])},['projectId','warehouseId','kind']),querystring:D2_PAGING}},async r=>({...await s.choices(d2session(r,auth,false),r.params.projectId!,r.params.warehouseId!,r.params.kind!,r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
 const ref=d2schemaObj({sourceKind:d2enumOf(kinds),sourceLayerId:D2_UUID},['sourceKind','sourceLayerId']),row=d2schemaObj({lineId:D2_UUID,observedQtyE3:{type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'}},['lineId','observedQtyE3']);
 const record=d2schemaObj({expectedVersion:D2_POS,actualCountDay:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},counts:{type:'array',minItems:1,maxItems:200,items:row},reasonCode},['expectedVersion','actualCountDay','counts']),decision=d2schemaObj({expectedVersion:D2_POS,reasonCode},['expectedVersion']);
 for(const [op,suffix,body] of [
  ['CREATE','',d2schemaObj({title:{type:'string',minLength:1,maxLength:80},sourceRefs:{type:'array',minItems:1,maxItems:200,items:ref},primaryAssigneeId:D2_UUID,secondaryAssigneeId:D2_UUID},['title','sourceRefs','primaryAssigneeId','secondaryAssigneeId'])],
  ['PRIMARY','/:id/primary',record],['SECONDARY','/:id/secondary',record],['REVIEW','/:id/review',decision],['CANCEL','/:id/cancel',decision]
 ] as const)app.post<Q>(base+suffix,{bodyLimit:65536,onRequest:async r=>{requireJson(r);},schema:{params:params(!!suffix),querystring:D2_EMPTY,body}},async r=>({...await s.mutate(d2session(r,auth,true),r.params.projectId!,r.params.warehouseId!,op,r.params.id??null,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
}
