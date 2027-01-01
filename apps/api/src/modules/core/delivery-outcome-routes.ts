import type {FastifyInstance,FastifySchema} from 'fastify';
import {DeliveryOutcomes,DeliveryOutcomeReads,ReturnInventoryReads,D2Error,type EvidenceFixtureStore,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const zero={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'};
const date={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',minLength:10,maxLength:10};
const wh='/api/v1/core/projects/:projectId/warehouses/:warehouseId',reviewed={type:'boolean',const:true};
const reason={type:'string',enum:['PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW']};
const versions={expectedSettlementVersion:zero,expectedResolutionVersion:zero};
const refusalPick={transitLineId:D2_UUID,rejectedBaseQtyE3:D2_POS,reason:{type:'string',enum:['QUANTITY_DISAGREEMENT','PACKAGE_DAMAGE','QUALITY_EXCEPTION','EXPIRY_EXCEEDED','CUSTOMER_REFUSES','OTHER_REVIEW']}};
const returnPick={refusalLineId:D2_UUID,lotId:D2_UUID,returnedBaseQtyE3:D2_POS};
type Work=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
export function registerFixtureDeliveryOutcomeRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
 const service=new DeliveryOutcomes(config.sessions,store),reads=new DeliveryOutcomeReads(config.sessions),inventory=new ReturnInventoryReads(config.sessions);
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'DELIVERY_OUTCOME_UNAVAILABLE',message:'Delivery outcome history unavailable',requestId:r.id});throw e;});
  function params(path:string){const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,D2_UUID])),names);}
  function get(path:string,query:FastifySchema['querystring'],work:Work){scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));}
  function post(path:string,props:Record<string,unknown>,work:Work,bodyLimit=16384){scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,Object.keys(props))}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));}
  const pid=(r:D2Req)=>d2param(r,'projectId'),wid=(r:D2Req)=>d2param(r,'warehouseId'),id=(r:D2Req)=>d2param(r,'id');
  for(const [path,mode] of [['/refusal-sources','REFUSAL_SOURCE'],['/refusals','REFUSAL'],['/rejected-return-sources','RETURN_SOURCE'],['/rejected-returns','RETURN']] as const){
   get(wh+path,D2_PAGING,(r,a)=>reads.read(a,pid(r),wid(r),mode,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(wh+path+'/:id',D2_EMPTY,(r,a)=>reads.read(a,pid(r),wid(r),mode,id(r)));
  }
  for(const [path,mode] of [['/return-quarantine-layers','LAYERS'],['/inventory-positions','POSITIONS']] as const){
   get(wh+path,D2_PAGING,(r,a)=>inventory.read(a,pid(r),wid(r),mode,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(wh+path+'/:id',D2_EMPTY,(r,a)=>inventory.read(a,pid(r),wid(r),mode,id(r)));
  }
  post(wh+'/dispatches/:id/refusals',{actualRefusalDate:date,proofKind:{type:'string',const:'MANUAL_CUSTOMER_REFUSAL'},proofReference:{type:'string',minLength:19,maxLength:19,pattern:'^POD-MAN-20[0-9]{2}-[0-9]{6}$'},...versions,rejectedAllocations:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(refusalPick,Object.keys(refusalPick))}},(r,a)=>service.mutate(a,pid(r),wid(r),'REFUSAL','REQUESTED',id(r),r.body,r.headers['idempotency-key'],r.id),64*1024);
  post(wh+'/refusals/:id/returns',{actualReturnDate:date,returnProofReference:{type:'string',minLength:19,maxLength:19,pattern:'^RTR-MAN-20[0-9]{2}-[0-9]{6}$'},...versions,receivedAllocations:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(returnPick,Object.keys(returnPick))}},(r,a)=>service.mutate(a,pid(r),wid(r),'RETURN','REQUESTED',id(r),r.body,r.headers['idempotency-key'],r.id),64*1024);
  for(const [path,op] of [['confirm','CONFIRMED'],['reject','REJECTED'],['cancel','CANCELLED']] as const)
   post(wh+'/refusals/:id/'+path,{expectedVersion:D2_POS,...(op==='CONFIRMED'?{manualProofReviewed:reviewed}:{reason})},(r,a)=>service.mutate(a,pid(r),wid(r),'REFUSAL',op,id(r),r.body,r.headers['idempotency-key'],r.id));
  for(const [path,op] of [['approve','APPROVED'],['reject','REJECTED'],['cancel','CANCELLED'],['void','VOIDED'],['post','POSTED']] as const)
   post(wh+'/rejected-returns/:id/'+path,{expectedVersion:D2_POS,...(op==='POSTED'?{manualProofReviewed:reviewed,...versions}:op==='APPROVED'?{manualProofReviewed:reviewed}:{reason})},(r,a)=>service.mutate(a,pid(r),wid(r),'RETURN',op,id(r),r.body,r.headers['idempotency-key'],r.id));
 });
}
