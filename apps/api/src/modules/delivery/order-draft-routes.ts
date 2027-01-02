import type {FastifyInstance,FastifyRequest} from 'fastify';
import {MediaDraftIntake,type MediaConfirmation,type MediaCapture,type MediaReview,ApprovedAliases,DeliveryPriceLifecycle,DraftFrontContract,type AliasEdit,AuthorizationDenied,DraftRuleError,DeliveryTerms,ProxyDrafts,TextIntakeCapture,TextOrderConfirmation,DraftAccessError,type ProposedTerms,type Selection,type TextReviewInput} from '@xph/db';
import {channelOf,csrf,webOrigin,requireJson,type FixtureAuthConfig} from '../core/auth-routes.js';

const uuid={type:'string',pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const ver={type:'string',pattern:'^[1-9][0-9]{0,18}$'} as const;
const int={type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const day={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const sha={type:'string',pattern:'^[a-f0-9]{64}$'} as const;
const obj=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
const nil=(s:object)=>({anyOf:[s,{type:'null'}]});
const str=(minLength:number,maxLength:number)=>({type:'string',minLength,maxLength});
const arr=(items:object,minItems=1,maxItems=200)=>({type:'array',minItems,maxItems,items});
type Req=FastifyRequest<{Params:Record<string,string>;Body:Record<string,unknown>;Querystring:Record<string,string>}>;
const base='/api/v1';
function session(r:Req,config:FixtureAuthConfig,write:boolean){
 const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
 if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();return {...a,csrfToken};
}
function val(r:Req,k:string){const v=r.params[k];if(typeof v!=='string')throw new DraftAccessError(400);return v;}
function requestKey(r:Req){const v=r.headers['idempotency-key'];if(typeof v!=='string'||!new RegExp(uuid.pattern).test(v))throw new DraftAccessError(400);return v;}
const target={customerId:uuid,warehouseId:uuid,deliveryDate:day};
const pick=obj({lineRef:uuid,skuId:uuid,unitId:uuid,qtyE3:ver});
const baseDecision=obj({line:{type:'integer',minimum:1,maximum:500},action:{enum:['KEEP','DROP','NOTE']},aliasId:nil(uuid),aliasVersion:nil(ver),lineRef:nil(uuid),reason:str(1,256)});
const dec={...baseDecision,properties:{...baseDecision.properties,manualCustomerId:uuid}};
const rq={version:ver,deliveryDate:day,decisions:arr(dec,1,500),picks:arr(pick)};
const cq={reviewFingerprint:sha,taskVersion:ver,reviewedLineRefs:arr(uuid),totalsChecked:{type:'boolean'}};
const terms={skuId:uuid,version:ver,tier:{enum:['CONTRACT','CUSTOMER_GUIDANCE','CUSTOMER_GRADE','PROJECT_BASE']},customerId:nil(uuid),gradeId:nil(uuid),
 baseUnitId:uuid,baseUnitVersion:ver,validFrom:day,validUntilExclusive:nil(day),taxRateBps:int,basis:{oneOf:[
 obj({kind:{const:'FIXED'},priceE4:ver}),obj({kind:{const:'RATIO'},basePriceE4:ver,numerator:ver,denominator:ver})]}};
export function registerDraftServices(app:FastifyInstance,c:FixtureAuthConfig){
 const price=new DeliveryTerms(c.sessions),proxy=new ProxyDrafts(c.sessions),text=new TextIntakeCapture(c.sessions),review=new TextOrderConfirmation(c.sessions);
 app.register(async sub=>{
  const life=new DeliveryPriceLifecycle(c.sessions),aliases=new ApprovedAliases(c.sessions),front=new DraftFrontContract(c.sessions);
  type Work=(r:Req,a:ReturnType<typeof session>)=>Promise<unknown>;
  function wire(method:'GET'|'POST',path:string,parameters:Record<string,unknown>,body:object|null,run:Work,query:object=obj({})){
   sub.route<{Params:Record<string,string>;Body:Record<string,unknown>;Querystring:Record<string,string>}>({method,url:base+path,bodyLimit:method==='POST'&&/\/(file|image)-intake$/.test(path)?5900000:method==='POST'&&/\/(file|image)-intake\//.test(path)?1600000:200*1024,
    ...(method==='POST'?{onRequest:async(r:Req)=>{requireJson(r);}}:{}),schema:{querystring:query,params:obj(parameters),...(body?{body}: {})},handler:async(r:Req)=>{
     try{return await run(r,session(r,c,method==='POST'));}catch(e){if(e instanceof DraftRuleError)throw new DraftAccessError(422);throw e;}
    }});
  }
  const d='/delivery/projects/:projectId',sm='/smart/projects/:projectId/text-intake',par={projectId:uuid},pr={...par,ruleId:uuid},job={...par,taskId:uuid};
  const media=new MediaDraftIntake(c.sessions);
  const region={type:'array',minItems:4,maxItems:4,items:{type:'integer',minimum:0,maximum:4096}};
  for(const k of ['DELIVERY_FILE','SMART_IMAGE'] as const){
   const m=k==='DELIVERY_FILE'?d+'/file-intake':'/smart/projects/:projectId/image-intake';
   const file={warehouseId:uuid,customerId:uuid,mediaType:{enum:k==='DELIVERY_FILE'?['text/csv']:['image/png','image/jpeg']},originalBase64:str(4,k==='DELIVERY_FILE'?349528:5592408),
    namespace:nil(str(1,80)),externalRef:nil(str(1,120)),supersedes:nil(obj({id:uuid,version:ver}))};
   const up={...obj(file),properties:{...file,manualRows:arr(obj({text:str(1,2048),region}),1,500)}};
   wire('POST',m,par,up,(r,a)=>media.capture(a,val(r,'projectId'),k,r.body as unknown as MediaCapture,requestKey(r)));
   wire('GET',m+'/:taskId/:version',{...job,version:ver},null,(r,a)=>media.read(a,val(r,'projectId'),k,val(r,'taskId'),val(r,'version')));
   const drow=obj({ref:uuid,action:{enum:['KEEP','DROP','NOTE']},reason:str(1,256),corrected:str(0,2048),skuId:nil(uuid),unitId:nil(uuid),unitVersion:nil(ver),qtyE3:nil(ver)});
   wire('POST',m+'/:taskId/review',job,obj({version:ver,deliveryDate:day,decisions:arr(drow,1,500)}),(r,a)=>media.review(a,val(r,'projectId'),k,val(r,'taskId'),r.body as unknown as MediaReview));
   wire('POST',m+'/:taskId/confirm',job,obj({version:ver,fingerprint:sha,totalsChecked:{const:true},reviewedLineRefs:arr(uuid,1,500)}),(r,a)=>media.confirm(a,val(r,'projectId'),k,val(r,'taskId'),r.body as unknown as MediaConfirmation,requestKey(r)));
  }
  const as='/smart/projects/:projectId/aliases/requests',ps={...par,requestId:uuid};
  const listQuery=(props:Record<string,unknown>,required:string[])=>({type:'object',additionalProperties:false,required,properties:props});
  const max={type:'string',pattern:'^[1-9][0-9]{0,2}$'};
  wire('GET',d+'/capabilities',par,null,(r,a)=>front.capabilities(a,val(r,'projectId'),String(r.query.warehouseId)),obj({warehouseId:uuid}));
  wire('GET',d+'/approval-inbox',par,null,(r,a)=>front.inbox(a,val(r,'projectId'),r.query.kind as 'PRICE'|'END'|'ALIAS',r.query.after??'',Number(r.query.limit??30)),listQuery({kind:{enum:['PRICE','END','ALIAS']},after:uuid,limit:max},['kind']));
  wire('GET',d+'/prices/rules',par,null,(r,a)=>life.list(a,val(r,'projectId'),String(r.query.skuId),r.query.afterId??null,r.query.afterVersion??null,Number(r.query.limit??30)),listQuery({skuId:uuid,afterId:uuid,afterVersion:ver,limit:max},['skuId']));
  wire('POST',d+'/prices/:ruleId/end-requests',pr,obj({version:ver,untilExclusive:day}),(r,a)=>life.requestEnd(a,val(r,'projectId'),val(r,'ruleId'),String(r.body.version),String(r.body.untilExclusive),requestKey(r)));
  wire('POST',as,par,obj({aliasId:nil(uuid),expectedVersion:int,kind:{enum:['CUSTOMER','SKU_UNIT']},customerId:uuid,alias:str(1,120),skuId:nil(uuid),unitId:nil(uuid),unitVersion:nil(ver),unitLabel:nil(str(1,80)),status:{enum:['ACTIVE','INACTIVE']}}),(r,a)=>aliases.request(a,val(r,'projectId'),r.body as unknown as AliasEdit,requestKey(r)));
  for(const act of ['approve','reject'] as const){
   const op=act==='approve'?'APPROVED':'REJECTED';
   wire('POST',d+'/prices/end-requests/:requestId/'+act,ps,obj({}),(r,a)=>life.decideEnd(a,val(r,'projectId'),val(r,'requestId'),op,requestKey(r)));
   wire('POST',as+'/:requestId/'+act,ps,obj({}),(r,a)=>aliases.decide(a,val(r,'projectId'),val(r,'requestId'),op,requestKey(r)));
  }
  wire('POST',d+'/prices/proposals',par,obj({ruleId:nil(uuid),terms:obj(terms)}),(r,a)=>price.propose(a,val(r,'projectId'),r.body.ruleId as string|null,r.body.terms as ProposedTerms,requestKey(r)));
  for(const v of ['approve','reject'] as const)wire('POST',d+'/prices/:ruleId/'+v,pr,obj({version:ver}),(r,a)=>price.decide(a,val(r,'projectId'),val(r,'ruleId'),String(r.body.version),v==='approve'?'APPROVED':'REJECTED',requestKey(r)));
  wire('POST',d+'/draft-intents',par,obj({...target,picks:arr(pick)}),(r,a)=>proxy.preview(a,{projectId:val(r,'projectId'),customerId:String(r.body.customerId),warehouseId:String(r.body.warehouseId),deliveryDate:String(r.body.deliveryDate)},r.body.picks as Selection[],requestKey(r)));
  wire('POST',d+'/draft-intents/:intentId/confirm',{...par,intentId:uuid},obj({fingerprint:sha}),(r,a)=>proxy.confirm(a,val(r,'projectId'),val(r,'intentId'),String(r.body.fingerprint),requestKey(r)));
  wire('POST',sm,par,obj({customerId:uuid,warehouseId:uuid,sourceText:str(1,32768)}),(r,a)=>text.capture(a,val(r,'projectId'),String(r.body.customerId),String(r.body.warehouseId),String(r.body.sourceText),requestKey(r)));
  wire('GET',sm+'/:taskId/:version',{...job,version:ver},null,(r,a)=>review.read(a,val(r,'projectId'),val(r,'taskId'),val(r,'version')));
  const build=(r:Req):TextReviewInput=>({taskId:val(r,'taskId'),projectId:val(r,'projectId'),version:String(r.body.version),deliveryDate:String(r.body.deliveryDate),decisions:r.body.decisions as TextReviewInput['decisions'],picks:r.body.picks as Selection[]});
  wire('POST',sm+'/:taskId/review',job,obj(rq),(r,a)=>review.review(a,build(r)));
  wire('POST',sm+'/:taskId/confirm',job,obj({...rq,confirmation:obj(cq)}),(r,a)=>review.submit(a,build(r),r.body.confirmation as Parameters<TextOrderConfirmation['submit']>[2],requestKey(r)));
 });
}
