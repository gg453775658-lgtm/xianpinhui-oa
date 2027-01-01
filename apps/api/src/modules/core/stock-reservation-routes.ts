import type {FastifyInstance,FastifySchema} from 'fastify';
import {StockDispatches,StockDispatchReader,StockReservations,ReservationPolicies,D2Error,EvidenceError,type EvidenceFixtureStore,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const zero={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const nullable=(schema:unknown)=>({anyOf:[schema,{type:'null'}]});
const customer='/api/v1/core/projects/:projectId/customers/:customerId/skus/:skuId/reservation-policy';
const warehouse='/api/v1/core/projects/:projectId/warehouses/:warehouseId';
const fields=(r:D2Req)=>({projectId:d2param(r,'projectId'),customerId:d2param(r,'customerId'),skuId:d2param(r,'skuId')});
type Job=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
export function registerFixtureReservationRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
 const stock=new StockReservations(config.sessions,store),policies=new ReservationPolicies(config.sessions),dispatch=new StockDispatches(config.sessions,store),reads=new StockDispatchReader(config.sessions);
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if((e instanceof D2Error||e instanceof EvidenceError)&&e.statusCode===503)return reply.code(503).send({code:'RESERVATION_UNAVAILABLE',message:'Stock reservation unavailable',requestId:r.id});throw e;});
  function params(path:string){const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,k==='version'?D2_POS:D2_UUID])),names);}
  function get(path:string,query:FastifySchema['querystring'],work:Job){scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));}
  function post(path:string,props:Record<string,unknown>,work:Job,bodyLimit=16384){scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,Object.keys(props))}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));}
  const known={expectedVersion:zero},bound={expectedVersion:D2_POS},reason={type:'string',maxLength:32};
  get(customer,D2_EMPTY,(r,a)=>policies.read(a,fields(r),'CURRENT'));
  get(customer+'/requests',D2_PAGING,(r,a)=>policies.read(a,fields(r),'REQUESTS',undefined,pageLimit(r.query.limit),r.query.after??''));
  get(customer+'/requests/:rid',D2_EMPTY,(r,a)=>policies.read(a,fields(r),'REQUEST',d2param(r,'rid')));
  get(customer+'/versions/:version',D2_EMPTY,(r,a)=>policies.read(a,fields(r),'VERSION',d2param(r,'version')));
  get(customer+'/versions',d2schemaObj({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},afterVersion:zero}),(r,a)=>policies.read(a,fields(r),'VERSIONS',undefined,pageLimit(r.query.limit),r.query.afterVersion??''));
  post(customer+'/requests',{...known,state:{type:'string',enum:['ACTIVE','DISABLED']},minimumRemainingDays:nullable({type:'integer',minimum:0,maximum:3660}),maxHoldMinutes:nullable({type:'integer',minimum:1,maximum:10080}),validUntilExclusive:nullable({type:'string',minLength:10,maxLength:10}),basisReference:nullable({type:'string',minLength:19,maxLength:19})},(r,a)=>policies.mutate(a,fields(r),'REQUESTED',undefined,r.body,r.headers['idempotency-key'],r.id));
  for(const [name,op] of [['approve','APPROVED'],['reject','REJECTED']] as const)post(customer+'/requests/:rid/'+name,op==='APPROVED'?known:{...known,reason},(r,a)=>policies.mutate(a,fields(r),op,d2param(r,'rid'),r.body,r.headers['idempotency-key'],r.id));
  for(const [path,list,detail] of [['/reservation-sources','SOURCES','SOURCE'],['/reservations','RESERVATIONS','RESERVATION']] as const){
   get(warehouse+path,D2_PAGING,(r,a)=>stock.read(a,d2param(r,'projectId'),d2param(r,'warehouseId'),list,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(warehouse+path+'/:id',D2_EMPTY,(r,a)=>stock.read(a,d2param(r,'projectId'),d2param(r,'warehouseId'),detail,d2param(r,'id')));
  }
  for(const [path,sent] of [['/dispatch-sources',false],['/dispatches',true]] as const){
   get(warehouse+path,D2_PAGING,(r,a)=>reads.read(a,d2param(r,'projectId'),d2param(r,'warehouseId'),sent,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(warehouse+path+'/:id',D2_EMPTY,(r,a)=>reads.read(a,d2param(r,'projectId'),d2param(r,'warehouseId'),sent,d2param(r,'id')));
  }
  get(warehouse+'/dispatches/:id/print-preview',D2_EMPTY,(r,a)=>reads.printPreview(a,d2param(r,'projectId'),d2param(r,'warehouseId'),d2param(r,'id')));
  const pick={position:{type:'integer',minimum:1,maximum:200},layerId:D2_UUID,lotId:D2_UUID,baseQtyE3:D2_POS};
  post(warehouse+'/reservations/:id/dispatch',{expectedReservationVersion:D2_POS,expectedDispatchVersion:zero,requestedBaseQtyE3:D2_POS,pickedAllocations:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(pick,Object.keys(pick))}},(r,a)=>dispatch.post(a,d2param(r,'projectId'),d2param(r,'warehouseId'),d2param(r,'id'),r.body,r.headers['idempotency-key'],r.id),64*1024);
  post(warehouse+'/reservations',{saleId:D2_UUID,saleApprovalVersion:D2_POS,saleContentVersion:D2_POS,saleLineId:D2_UUID,requestedBaseQtyE3:D2_POS,expectedPolicyVersion:D2_POS},(r,a)=>stock.mutate(a,d2param(r,'projectId'),d2param(r,'warehouseId'),'REQUESTED',undefined,r.body,r.headers['idempotency-key'],r.id));
  for(const [name,op] of [['confirm','CONFIRMED'],['reject','REJECTED'],['cancel','CANCELLED'],['release','RELEASED'],['expire','EXPIRED']] as const)post(warehouse+'/reservations/:id/'+name,op==='EXPIRED'||op==='CONFIRMED'?bound:{...bound,reason},(r,a)=>stock.mutate(a,d2param(r,'projectId'),d2param(r,'warehouseId'),op,d2param(r,'id'),r.body,r.headers['idempotency-key'],r.id));
 });
}
