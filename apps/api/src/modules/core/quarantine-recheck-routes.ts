import type {FastifyInstance} from 'fastify';
import {D2Error,QuarantineRechecks,recheckKinds,recheckPhysicalResults,recheckReasons,POLICY_SLOTS,type EvidenceFixtureStore} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_POS,D2_EMPTY,D2_PAGING,d2enumOf,d2param,d2schemaObj,d2session,type D2Req} from './compliance-rule-routes.js';
const base='/api/v1/core/projects/:projectId/warehouses/:warehouseId/quarantine-rechecks';
const parameter=(extra:Record<string,unknown>={})=>{const fields={projectId:D2_UUID,warehouseId:D2_UUID,...extra};return d2schemaObj(fields,Object.keys(fields));};
export function registerQuarantineRechecks(app:FastifyInstance,auth:FixtureAuthConfig,store:EvidenceFixtureStore){
 const s=new QuarantineRechecks(auth.sessions,store);
 app.register(async g=>{
   g.setErrorHandler((e,r,res)=>{if(e instanceof D2Error&&e.statusCode===503)return res.code(503).send({code:'QUARANTINE_SOURCE_UNAVAILABLE',message:'隔离实物或来源资料暂时无法核对',requestId:r.id});throw e;});
   type Q={Params:Record<string,string>;Querystring:Record<string,string>};
   const p=(r:D2Req)=>d2param(r,'projectId'),w=(r:D2Req)=>d2param(r,'warehouseId');
   g.get<Q>('/api/v1/core/my/quarantine-recheck-scopes',{exposeHeadRoute:false,schema:{querystring:d2schemaObj({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:{type:'string',minLength:73,maxLength:73}})}},async r=>({...await s.scopes(d2session(r,auth,false),r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
   g.get<Q>(base,{exposeHeadRoute:false,schema:{params:parameter(),querystring:D2_PAGING}},async r=>({...await s.read(d2session(r,auth,false),p(r),w(r),undefined,r.query.after,pageLimit(r.query.limit)),requestId:r.id}));
   g.get<Q>(base+'/:id',{exposeHeadRoute:false,schema:{params:parameter({id:D2_UUID}),querystring:D2_EMPTY}},async r=>({...await s.read(d2session(r,auth,false),p(r),w(r),d2param(r,'id')),requestId:r.id}));
   g.get<Q>(base+'/sources/:kind',{exposeHeadRoute:false,schema:{params:parameter({kind:d2enumOf(recheckKinds)}),querystring:D2_PAGING}},async r=>{
     const kind=recheckKinds.find(k=>k===r.params.kind);if(!kind)throw new D2Error(400);
     return {...await s.sources(d2session(r,auth,false),p(r),w(r),kind,r.query.after,pageLimit(r.query.limit)),requestId:r.id};
   });
   const ref=d2schemaObj({slot:d2enumOf(POLICY_SLOTS),recordId:D2_UUID,version:D2_POS},['slot','recordId','version']);
   for(const [suffix,op,fields] of [
     ['', 'SUBMIT', {sourceKind:d2enumOf(recheckKinds),sourceLayerId:D2_UUID,actualInspectionDate:{type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},observedQtyE3:{type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'},physicalResult:d2enumOf(recheckPhysicalResults),reasonCode:d2enumOf(recheckReasons)}],
     ['/:id/review','REVIEW',{expectedVersion:D2_POS,decision:d2enumOf(['CONTINUE_QUARANTINE','RELEASE_PENDING']),evidenceRefs:{type:'array',maxItems:5,items:ref},reasonCode:d2enumOf(recheckReasons)}],
     ['/:id/cancel','CANCEL',{expectedVersion:D2_POS,reasonCode:d2enumOf(['ENTRY_WITHDRAWN'])}]
   ] as const)g.post<Q>(base+suffix,{bodyLimit:4096,onRequest:async r=>{requireJson(r);},schema:{params:parameter(suffix?{id:D2_UUID}:{}),querystring:D2_EMPTY,body:d2schemaObj(fields,Object.keys(fields))}},async r=>({...await s.mutate(d2session(r,auth,true),p(r),w(r),op,suffix?d2param(r,'id'):null,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
 });
}
