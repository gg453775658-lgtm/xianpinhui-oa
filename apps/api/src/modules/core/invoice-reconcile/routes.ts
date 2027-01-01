import type {FastifyInstance,FastifySchema} from 'fastify';
import {PaperInvoices,InvoiceMatches,ProjectInvoiceLedger,D2Error,type InvoiceFinanceSources,type D2Session} from '@xph/db';
import {type FixtureAuthConfig,pageLimit,requireJson} from '../auth-routes.js';
import {D2_UUID,D2_EMPTY,D2_PAGING,D2_POS,d2schemaObj,d2param,d2session,type D2Req} from '../compliance-rule-routes.js';
const z={type:'string',pattern:'^(0|[1-9][0-9]{0,18})$',minLength:1,maxLength:19};
const date={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',minLength:10,maxLength:10};
const digits={type:'string',minLength:1,maxLength:32,pattern:'^[0-9]+$'};
const amount={grossCents:D2_POS,netCents:z,taxCents:z};
const paperLine={projectId:D2_UUID,taxRateBps:z,redOfLineId:D2_UUID,...amount};
const itemKind={type:'string',enum:['AR','AP']};
const matchLine={invoiceLineId:D2_UUID,itemKind,itemId:D2_UUID,expectedSourceVersion:z,reversalOfLineId:D2_UUID,...amount};
const reason={type:'string',enum:['PAPER_DISAGREEMENT','STALE_SOURCE','NOT_NEEDED','OTHER_REVIEW']};
const project='/api/v1/core/projects/:projectId',org='/api/v1/core/invoice-records';
type Work=(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>;
function routes(app:FastifyInstance,config:FixtureAuthConfig,register:(h:{get:(path:string,query:FastifySchema['querystring'],work:Work)=>void;post:(path:string,props:Record<string,unknown>,required:readonly string[],work:Work)=>void})=>void){
 app.register(async scoped=>{
  scoped.setErrorHandler((e,r,reply)=>{if(e instanceof D2Error)return reply.code(e.statusCode).send({code:'INVOICE_REQUEST_REJECTED',message:'Invoice request rejected',requestId:r.id});throw e;});
  function params(path:string){const names=[...path.matchAll(/:(\w+)/g)].map(x=>x[1]!);return d2schemaObj(Object.fromEntries(names.map(k=>[k,k==='kind'?itemKind:D2_UUID])),names);}
  function get(path:string,query:FastifySchema['querystring'],work:Work){scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema:{params:params(path),querystring:query}},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));}
  function post(path:string,props:Record<string,unknown>,required:readonly string[],work:Work){scoped.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{bodyLimit:96*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(path),querystring:D2_EMPTY,body:d2schemaObj(props,[...required])}},async r=>({...await work(r,d2session(r,config,true)),requestId:r.id}));}
  register({get,post});
 });
}
function decisionShape(op: string){return {expectedVersion:D2_POS,...(op==='APPROVED'||op==='POSTED'?{manualReviewed:{type:'boolean',const:true}}:{reason})};}
const decisions=[['approve','APPROVED'],['reject','REJECTED'],['cancel','CANCELLED'],['void','VOIDED'],['post','POSTED']] as const;
const key=(r:D2Req)=>r.headers['idempotency-key'];
const pid=(r:D2Req)=>d2param(r,'projectId'),id=(r:D2Req)=>d2param(r,'id');
/** Explicit fixture route only. Registration never invokes tax controls. */
export function registerFixturePaperInvoiceRoutes(app:FastifyInstance,config:FixtureAuthConfig){
 const service=new PaperInvoices(config.sessions);
 routes(app,config,({get,post})=>{
  const props={direction:{type:'string',enum:['PURCHASE','SALES']},paperKind:{type:'string',enum:['BLUE','RED']},partyId:D2_UUID,invoiceType:{type:'string',enum:['PAPER_ORDINARY','PAPER_SPECIAL','ELECTRONIC_ORDINARY','ELECTRONIC_SPECIAL']},invoiceNumber:digits,invoiceCode:{anyOf:[digits,{type:'null'}]},issueDate:date,redInvoiceRef:D2_UUID,...amount,lines:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(paperLine,Object.keys(paperLine).filter(k=>k!=='redOfLineId'))}};
  post(org,props,Object.keys(props).filter(k=>k!=='redInvoiceRef'),(r,a)=>service.request(a,r.body,key(r),r.id));
  get(org,d2schemaObj({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:D2_UUID,status:{type:'string',enum:['REQUESTED','APPROVED','POSTED','REJECTED','CANCELLED','VOIDED']}}),(r,a)=>service.list(a,pageLimit(r.query.limit),r.query.after??'',r.query.status));
  get(org+'/:id',D2_EMPTY,(r,a)=>service.detail(a,id(r)));
  get(project+'/invoices',D2_PAGING,(r,a)=>service.projectList(a,pid(r),pageLimit(r.query.limit),r.query.after??''));
  for(const [path,op] of decisions){const shape=decisionShape(op);post(org+'/:id/'+path,shape,Object.keys(shape),(r,a)=>service.change(a,id(r),op,r.body,key(r),r.id));}
 });
}
export function registerFixtureInvoiceMatchingRoutes(app:FastifyInstance,config:FixtureAuthConfig,finance:InvoiceFinanceSources){
 // The integrator passes ONLY the actual local 021/022 helpers (not an
 // identity selected by the client or a fabricated read model).
 const matches=new InvoiceMatches(config.sessions,finance),ledger=new ProjectInvoiceLedger(config.sessions,finance);
 routes(app,config,({get,post})=>{
  const shape={kind:{type:'string',const:'MATCH'},lines:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(matchLine,Object.keys(matchLine).filter(k=>k!=='reversalOfLineId'))}};
  const reverse={kind:{type:'string',const:'REVERSE'},lines:{type:'array',minItems:1,maxItems:200,items:d2schemaObj(matchLine,Object.keys(matchLine))}};
  get(project+'/invoice-matches',D2_PAGING,(r,a)=>matches.read(a,pid(r),undefined,pageLimit(r.query.limit),r.query.after??''));
  get(project+'/invoice-matches/:id',D2_EMPTY,(r,a)=>matches.read(a,pid(r),id(r),1,''));
  get(project+'/invoice-sources/:kind/:id',D2_EMPTY,(r,a)=>matches.source(a,pid(r),r.params.kind==='AR'?'AR':'AP',id(r)));
  post(project+'/invoice-matches',shape,Object.keys(shape),(r,a)=>matches.request(a,pid(r),r.body,key(r),r.id));
  post(project+'/invoice-matches/:id/reversals',reverse,Object.keys(reverse),(r,a)=>matches.request(a,pid(r),r.body,key(r),r.id,id(r)));
  for(const [path,op] of decisions){const input=decisionShape(op);post(project+'/invoice-matches/:id/'+path,input,Object.keys(input),(r,a)=>matches.change(a,pid(r),id(r),op,r.body,key(r),r.id));}
  get(project+'/ledger-summary',d2schemaObj({from:date,toExclusive:date},['from','toExclusive']),(r,a)=>ledger.summary(a,pid(r),r.query.from!,r.query.toExclusive!));
 });
}
