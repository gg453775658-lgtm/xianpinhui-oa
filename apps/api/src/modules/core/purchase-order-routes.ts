import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {PurchaseOrders,PurchaseError,PURCHASE_REJECT_REASONS,AuthorizationDenied,type PurchaseOperation,type PurchaseSession} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const POS={type:'string',minLength:1,maxLength:19,pattern:'^[1-9][0-9]{0,18}$'} as const;
const NONNEG={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const LIMIT={type:'string',pattern:'^[1-9][0-9]{0,2}$'} as const;
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
const NULL_ID={anyOf:[UUID,{type:'null'}]};
const line={skuId:UUID,unitId:UUID,expectedUnitVersion:POS,qtyE3:POS,expectedManufacturerId:NULL_ID,purchasePriceE4:POS,taxRateBps:NONNEG};
const requiredLine=['skuId','unitId','expectedUnitVersion','qtyE3','purchasePriceE4','taxRateBps'];
function body(properties:Readonly<Record<string,unknown>>,required:readonly string[]){return {type:'object',additionalProperties:false,properties,required};}
function content(revise:boolean){return {supplierId:UUID,warehouseId:UUID,plannedDeliveryDate:DATE,lines:{type:'array',minItems:1,maxItems:200,items:body(revise?{...line,lineId:NULL_ID}:line,requiredLine)}};}
function params(level:1|2|3){
  return body(level===1?{projectId:UUID}:level===2?{projectId:UUID,poId:UUID}:{projectId:UUID,poId:UUID,contentVersion:POS},level===1?['projectId']:level===2?['projectId','poId']:['projectId','poId','contentVersion']);
}
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function val(r:Req,k:string):string{const v=r.params[k];if(typeof v!=='string')throw new PurchaseError(400);return v;}
function session(r:FastifyRequest,config:FixtureAuthConfig,write:boolean):PurchaseSession{
  const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();return {...a,csrfToken};
}
export function registerFixturePurchaseRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=new PurchaseOrders(config.sessions),base='/api/v1/core/projects/:projectId/purchase-orders';
  app.register(async scope=>{
    const read=(suffix:string,schema:FastifySchema,work:(r:Req,a:PurchaseSession)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,session(r,config,false)),requestId:r.id}));
    };
    read('',{params:params(1),querystring:body({limit:LIMIT,after:UUID},[])},(r,a)=>service.list(a,val(r,'projectId'),pageLimit(r.query.limit),r.query.after??''));
    read('/:poId',{params:params(2),querystring:EMPTY},(r,a)=>service.latest(a,val(r,'projectId'),val(r,'poId')));
    read('/:poId/revisions',{params:params(2),querystring:body({limit:LIMIT,afterVersion:NONNEG},[])},(r,a)=>service.revisions(a,val(r,'projectId'),val(r,'poId'),pageLimit(r.query.limit),r.query.afterVersion??'0'));
    read('/:poId/revisions/:contentVersion',{params:params(3),querystring:EMPTY},(r,a)=>service.revision(a,val(r,'projectId'),val(r,'poId'),val(r,'contentVersion')));
    const mutate=(suffix:string,level:1|2,op:PurchaseOperation,properties:Readonly<Record<string,unknown>>,required:readonly string[])=>{
      scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+suffix,{
        bodyLimit:128*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(level),querystring:EMPTY,body:body(properties,required)},
      },async r=>({...await service.mutate(session(r,config,true),op,val(r,'projectId'),r.params.poId,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
    };
    const required=['supplierId','warehouseId','plannedDeliveryDate','lines'];
    mutate('',1,'CREATE',content(false),required);
    mutate('/:poId/revisions',2,'REVISE',{...content(true),expectedVersion:POS},['expectedVersion',...required]);
    mutate('/:poId/submit',2,'SUBMIT',{expectedVersion:POS},['expectedVersion']);
    mutate('/:poId/approve',2,'APPROVE',{expectedVersion:POS},['expectedVersion']);
    mutate('/:poId/reject',2,'REJECT',{expectedVersion:POS,reason:{type:'string',enum:PURCHASE_REJECT_REASONS}},['expectedVersion','reason']);
  });
}
