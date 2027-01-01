import type {FastifyInstance,FastifySchema} from 'fastify';
import {CashAllocations,CashRecords,FinanceCounterparties,D2Error,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const date={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'};
const proofReference={type:'string',minLength:20,maxLength:20,pattern:'^CASH-MAN-20[0-9]{2}-[0-9]{6}$'};
const direction={type:'string',enum:['RECEIPT','PAYMENT']},reason={type:'string',enum:['PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW']};
const array=(props:Record<string,unknown>)=>({type:'array',minItems:1,maxItems:200,items:d2schemaObj(props,Object.keys(props))});
type Work=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
const core='/api/v1/core',project=core+'/projects/:projectId',records=core+'/cash-records',allocations=project+'/cash-allocations',parts=project+'/cash-parts';
export function registerFixtureCashRoutes(app:FastifyInstance,config:FixtureAuthConfig){
 const cash=new CashRecords(config.sessions),allocation=new CashAllocations(config.sessions),counterparties=new FinanceCounterparties(config.sessions);
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'CASH_HISTORY_UNAVAILABLE',message:'Internal accounting history unavailable',requestId:r.id});throw e;});
  const params=(path:string)=>{const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,D2_UUID])),names);};
  const get=(path:string,query:FastifySchema['querystring'],work:Work)=>scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));
  const post=(path:string,props:Record<string,unknown>,work:Work)=>scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit:64*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,Object.keys(props))}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));
  const pid=(r:D2Req)=>d2param(r,'projectId'),id=(r:D2Req)=>d2param(r,'id'),idem=(r:D2Req)=>r.headers['idempotency-key'];
  get(project+'/finance-counterparties',d2schemaObj({purpose:{type:'string',enum:['CASH_REGISTRATION','INVOICE_REGISTRATION']},
   partyKind:{type:'string',enum:['CUSTOMER','SUPPLIER']},limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:D2_UUID},['purpose','partyKind']),
   (r,a)=>counterparties.list(a,pid(r),r.query.purpose,r.query.partyKind,r.query.limit===undefined?25:pageLimit(r.query.limit),r.query.after??''));
  get(records,D2_PAGING,(r,a)=>cash.read(a,undefined,pageLimit(r.query.limit),r.query.after??''));get(records+'/:id',D2_EMPTY,(r,a)=>cash.read(a,id(r)));
  get(parts,D2_PAGING,(r,a)=>cash.parts(a,pid(r),undefined,pageLimit(r.query.limit),r.query.after??''));get(parts+'/:id',D2_EMPTY,(r,a)=>cash.parts(a,pid(r),id(r)));
  get(allocations,D2_PAGING,(r,a)=>allocation.read(a,pid(r),undefined,pageLimit(r.query.limit),r.query.after??''));get(allocations+'/:id',D2_EMPTY,(r,a)=>allocation.read(a,pid(r),id(r)));
  post(records,{direction,partyId:D2_UUID,proofReference,actualDate:date,totalCents:D2_POS,parts:array({projectId:D2_UUID,amountCents:D2_POS})},(r,a)=>cash.mutate(a,'REQUESTED',null,r.body,idem(r)));
  post(records+'/:id/corrections',{proofReference,actualDate:date},(r,a)=>cash.mutate(a,'REQUESTED',null,r.body,idem(r),id(r)));
  post(allocations,{direction,partyId:D2_UUID,proofReference,actualDate:date,lines:array({cashPartId:D2_UUID,itemKind:{type:'string',enum:['AR','AP']},itemId:D2_UUID,amountCents:D2_POS})},(r,a)=>allocation.mutate(a,pid(r),'REQUESTED',null,r.body,idem(r)));
  post(allocations+'/:id/reversals',{proofReference,actualDate:date,lines:array({originalLineId:D2_UUID,amountCents:D2_POS})},(r,a)=>allocation.mutate(a,pid(r),'REQUESTED',null,r.body,idem(r),id(r)));
  for(const [path,op] of [['approve','APPROVED'],['reject','REJECTED'],['cancel','CANCELLED'],['void','VOIDED'],['post','POSTED']] as const){
   const body={expectedVersion:D2_POS,...(op==='APPROVED'||op==='POSTED'?{manualReviewed:{type:'boolean',const:true}}:{reason})};
   post(records+'/:id/'+path,body,(r,a)=>cash.mutate(a,op,id(r),r.body,idem(r)));
   post(allocations+'/:id/'+path,body,(r,a)=>allocation.mutate(a,pid(r),op,id(r),r.body,idem(r)));
  }
 });
}
