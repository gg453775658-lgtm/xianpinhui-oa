import type {FastifyInstance,FastifySchema} from 'fastify';
import {SignedReturns,D2Error,type EvidenceFixtureStore,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const zero={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'};
const date={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',minLength:10,maxLength:10};
const wh='/api/v1/core/projects/:projectId/warehouses/:warehouseId',reviewed={type:'boolean',const:true};
const reason={type:'string',enum:['PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW']};
type Work=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
export function registerFixtureSignedReturnRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
 const service=new SignedReturns(config.sessions,store);
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'SIGNED_RETURN_UNAVAILABLE',message:'Signed return history unavailable',requestId:r.id});throw e;});
  function params(path:string){const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,D2_UUID])),names);}
  function get(path:string,query:FastifySchema['querystring'],work:Work){scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));}
  function post(path:string,props:Record<string,unknown>,work:Work,bodyLimit=16384){scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,Object.keys(props))}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));}
  const pid=(r:D2Req)=>d2param(r,'projectId'),wid=(r:D2Req)=>d2param(r,'warehouseId'),id=(r:D2Req)=>d2param(r,'id');

  for(const [path,isSource] of [['/signed-return-sources',true],['/signed-returns',false]] as const){
   get(wh+path,D2_PAGING,(r,a)=>service.read(a,pid(r),wid(r),isSource,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(wh+path+'/:id',D2_EMPTY,(r,a)=>service.read(a,pid(r),wid(r),isSource,id(r)));
  }
  const mandatory={kind:{type:'string',enum:['PHYSICAL_RETURN','VALUE_CORRECTION']},actualDate:date,proofReference:{type:'string',minLength:19,maxLength:20,pattern:'^(COR|SRET)-MAN-20[0-9]{2}-[0-9]{6}$'},expectedCorrectionVersion:zero};
  const pick={transitLineId:D2_UUID,lotId:D2_UUID,returnedBaseQtyE3:D2_POS};
  const path=wh+'/signatures/:id/signed-returns';
  scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit:65536,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj({...mandatory,receivedAllocations:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(pick,Object.keys(pick))}},Object.keys(mandatory))}},async r=>({...await service.mutate(d2session(r,config,true),pid(r),wid(r),'REQUESTED',id(r),r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
  for(const [suffix,op] of [['approve','APPROVED'],['reject','REJECTED'],['cancel','CANCELLED'],['void','VOIDED'],['post','POSTED']] as const){
   post(wh+'/signed-returns/:id/'+suffix,{expectedVersion:D2_POS,...(op==='POSTED'?{manualProofReviewed:reviewed,expectedCorrectionVersion:zero}:op==='APPROVED'?{manualProofReviewed:reviewed}:{reason})},(r,a)=>service.mutate(a,pid(r),wid(r),op,id(r),r.body,r.headers['idempotency-key'],r.id));
  }
 });
}
