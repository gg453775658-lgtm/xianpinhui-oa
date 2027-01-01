import type {FastifyInstance,FastifySchema} from 'fastify';
import {DeliverySignatures,SignatureReads,D2Error,type EvidenceFixtureStore,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const zero={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const date={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',minLength:10,maxLength:10};
const project='/api/v1/core/projects/:projectId',warehouse=project+'/warehouses/:warehouseId';
type Work=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
export function registerFixtureSignatureRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
 const service=new DeliverySignatures(config.sessions,store),reads=new SignatureReads(config.sessions);
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'SIGNATURE_UNAVAILABLE',message:'Signature history unavailable',requestId:r.id});throw e;});
  function params(path:string){const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,D2_UUID])),names);}
  function get(path:string,query:FastifySchema['querystring'],work:Work){scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));}
  function post(path:string,props:Record<string,unknown>,work:Work,bodyLimit=16384){scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,Object.keys(props).filter(k=>k!=='expectedResolutionVersion'))}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));}
  const pid=(r:D2Req)=>d2param(r,'projectId'),wid=(r:D2Req)=>d2param(r,'warehouseId'),id=(r:D2Req)=>d2param(r,'id');
  for(const [path,mode] of [['/signature-sources','SOURCE'],['/signatures','SIGNATURE']] as const){
   get(warehouse+path,D2_PAGING,(r,a)=>reads.read(a,pid(r),wid(r),mode,undefined,pageLimit(r.query.limit),r.query.after??''));
   get(warehouse+path+'/:id',D2_EMPTY,(r,a)=>reads.read(a,pid(r),wid(r),mode,id(r)));
  }
  get(warehouse+'/signatures/:id/financial-preview',D2_EMPTY,(r,a)=>reads.read(a,pid(r),wid(r),'PREVIEW',id(r)));
  get(project+'/receivables',D2_PAGING,(r,a)=>reads.receivables(a,pid(r),undefined,pageLimit(r.query.limit),r.query.after??''));
  get(project+'/receivables/:id',D2_EMPTY,(r,a)=>reads.receivables(a,pid(r),id(r)));
  const pick={transitLineId:D2_UUID,acceptedBaseQtyE3:D2_POS};
  post(warehouse+'/dispatches/:id/signatures',{expectedSettlementVersion:zero,expectedResolutionVersion:zero,actualReceiptDate:date,proofKind:{type:'string',const:'MANUAL_CUSTOMER_ACK'},proofReference:{type:'string',minLength:19,maxLength:19,pattern:'^POD-MAN-20[0-9]{2}-[0-9]{6}$'},acceptedAllocations:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(pick,Object.keys(pick))}},(r,a)=>service.mutate(a,pid(r),wid(r),'REQUESTED',id(r),r.body,r.headers['idempotency-key'],r.id),64*1024);
  const confirmed={type:'boolean',const:true},reason={type:'string',enum:['PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW']};
  for(const [path,op] of [['approve','APPROVED'],['reject','REJECTED'],['cancel','CANCELLED'],['void','VOIDED'],['post','POSTED']] as const){
   const shape={expectedVersion:D2_POS,...(op==='POSTED'?{manualProofReviewed:confirmed,expectedSettlementVersion:zero,expectedResolutionVersion:zero,expectedSaleRecognitionVersion:zero}:op==='APPROVED'?{manualProofReviewed:confirmed}:{reason})};
   post(warehouse+'/signatures/:id/'+path,shape,(r,a)=>service.mutate(a,pid(r),wid(r),op,id(r),r.body,r.headers['idempotency-key'],r.id));
  }
 });
}
