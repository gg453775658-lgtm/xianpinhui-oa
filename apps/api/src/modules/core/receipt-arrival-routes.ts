import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {ReceiptArrivals,ReceiptArrivalError,ARRIVAL_REJECTION_REASONS,ARRIVAL_REVIEW_RETURN_REASONS,ARRIVAL_REPORT_TYPES,AuthorizationDenied,type ReceiptArrivalOperation,type ReceiptArrivalSession} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const POS={type:'string',minLength:1,maxLength:19,pattern:'^[1-9][0-9]{0,18}$'} as const;
const NONNEG={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const LIMIT={type:'string',pattern:'^[1-9][0-9]{0,2}$'} as const;
const NULL={type:'null'} as const;
const nullable=(x:unknown)=>({anyOf:[x,NULL]});
const enumOf=(values:readonly string[])=>({type:'string',enum:values});
function obj(properties:Readonly<Record<string,unknown>>,required:readonly string[]=[]){return {type:'object',additionalProperties:false,properties,required};}
const EMPTY=obj({});
const report=obj({type:enumOf(ARRIVAL_REPORT_TYPES),recordId:UUID,version:POS},['type','recordId','version']);
function body(revise:boolean){
  const split={sourceLineId:UUID,observedSkuId:UUID,baseUnitId:UUID,baseUnitVersion:POS,arrivedBaseQtyE3:POS,temporaryCustodyBaseQtyE3:NONNEG,immediateRejectedBaseQtyE3:NONNEG,
    rejectionReason:nullable(enumOf(ARRIVAL_REJECTION_REASONS)),actualManufacturerId:nullable(UUID),batchNo:nullable({type:'string',maxLength:1024}),productionDate:nullable(DATE),endDate:nullable(DATE),endBoundary:nullable(enumOf(['INCLUSIVE_DATE','EXCLUSIVE_DATE'])),
    reports:{type:'array',maxItems:2,items:report}};
  return {observedSupplierId:nullable(UUID),splits:{type:'array',minItems:1,maxItems:200,items:obj(revise?{...split,splitId:nullable(UUID)}:split,['sourceLineId','observedSkuId','baseUnitId','baseUnitVersion','arrivedBaseQtyE3','temporaryCustodyBaseQtyE3','immediateRejectedBaseQtyE3'])}};
}
const baseParams={projectId:UUID,warehouseId:UUID};
const params=(kind:'scope'|'po'|'receipt'|'revision')=>obj({...baseParams,...(kind==='po'?{poId:UUID}:kind==='receipt'?{receiptId:UUID}:kind==='revision'?{receiptId:UUID,contentVersion:POS}:{})},
  ['projectId','warehouseId',...(kind==='po'?['poId']:kind==='receipt'?['receiptId']:kind==='revision'?['receiptId','contentVersion']:[])]);
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function val(r:Req,k:string):string{const v=r.params[k];if(typeof v!=='string')throw new ReceiptArrivalError(400);return v;}
function session(r:FastifyRequest,config:FixtureAuthConfig,write:boolean):ReceiptArrivalSession{
  const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();return {...a,csrfToken};
}
export function registerFixtureReceiptArrivalRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=new ReceiptArrivals(config.sessions),prefix='/api/v1/core/projects/:projectId/warehouses/:warehouseId';
  app.register(async scope=>{
    const read=(suffix:string,schema:FastifySchema,work:(r:Req,a:ReceiptArrivalSession,p:string,w:string)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,session(r,config,false),val(r,'projectId'),val(r,'warehouseId')),requestId:r.id}));
    };
    const paging=obj({limit:LIMIT,after:UUID});
    read('/supplier-receipt-performance',{params:params('scope'),querystring:obj({fromDay:DATE,throughDay:DATE,supplierId:UUID},['fromDay','throughDay'])},
      (r,a,p,w)=>service.supplierPerformance(a,p,w,r.query.fromDay,r.query.throughDay,r.query.supplierId));

    read('/receipt-sources',{params:params('scope'),querystring:paging},(r,a,p,w)=>service.sources(a,p,w,pageLimit(r.query.limit),r.query.after??''));
    read('/receipt-sources/:poId',{params:params('po'),querystring:EMPTY},(r,a,p,w)=>service.source(a,p,w,val(r,'poId')));
    read('/receipt-sources/:poId/lines/:sourceLineId/manufacturer-options',{
      params:obj({...baseParams,poId:UUID,sourceLineId:UUID},['projectId','warehouseId','poId','sourceLineId']),
      querystring:obj({approvedContentVersion:POS,limit:LIMIT,after:UUID},['approvedContentVersion'])
    },(r,a,p,w)=>service.manufacturerOptions(a,p,w,val(r,'poId'),val(r,'sourceLineId'),r.query.approvedContentVersion,pageLimit(r.query.limit),r.query.after??''));
    read('/receipt-sources/:poId/lines/:sourceLineId/report-options',{
      params:obj({...baseParams,poId:UUID,sourceLineId:UUID},['projectId','warehouseId','poId','sourceLineId']),
      querystring:obj({approvedContentVersion:POS,actualManufacturerId:UUID,batchNo:{type:'string',minLength:1,maxLength:1024},productionDate:DATE},['approvedContentVersion','actualManufacturerId','batchNo','productionDate'])
    },(r,a,p,w)=>service.reportOptions(a,p,w,val(r,'poId'),val(r,'sourceLineId'),r.query.approvedContentVersion,r.query.actualManufacturerId,r.query.batchNo,r.query.productionDate));
    read('/receipts',{params:params('scope'),querystring:paging},(r,a,p,w)=>service.list(a,p,w,pageLimit(r.query.limit),r.query.after??''));
    read('/receipts/:receiptId',{params:params('receipt'),querystring:EMPTY},(r,a,p,w)=>service.latest(a,p,w,val(r,'receiptId')));
    read('/receipts/:receiptId/revisions',{params:params('receipt'),querystring:obj({limit:LIMIT,afterVersion:NONNEG})},(r,a,p,w)=>service.revisions(a,p,w,val(r,'receiptId'),pageLimit(r.query.limit),r.query.afterVersion??'0'));
    read('/receipts/:receiptId/revisions/:contentVersion',{params:params('revision'),querystring:EMPTY},(r,a,p,w)=>service.revision(a,p,w,val(r,'receiptId'),val(r,'contentVersion')));
    const mutate=(suffix:string,op:ReceiptArrivalOperation,properties:Readonly<Record<string,unknown>>,required:readonly string[])=>{
      scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+'/receipts'+suffix,{
        bodyLimit:256*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(op==='CREATE'?'scope':'receipt'),querystring:EMPTY,body:obj(properties,required)},
      },async (r,reply)=>{
        try{return {...await service.mutate(session(r,config,true),op,val(r,'projectId'),val(r,'warehouseId'),r.params.receiptId,r.body,r.headers['idempotency-key'],r.id),requestId:r.id};}
        catch(error){
          // Only domain-confirmed safe guidance after real source/scope resolution. Other errors retain global semantics.
          if(error instanceof ReceiptArrivalError&&error.statusCode===422&&error.businessCode!==null){
            const message=error.businessCode==='SOURCE_MISMATCH'?'来源与已批准计划不符，请先隔离待核；本次未登记':'超出批准剩余到货额度，请隔离超量待核；本次未登记';
            return reply.code(422).send({code:error.businessCode,message,requestId:r.id});
          }
          throw error;
        }
      });
    };
    mutate('','CREATE',{poId:UUID,expectedApprovedContentVersion:POS,...body(false)},['poId','expectedApprovedContentVersion','observedSupplierId','splits']);
    mutate('/:receiptId/revisions','REVISE',{expectedVersion:POS,...body(true),correctionReason:nullable(enumOf(['OBSERVATION_CORRECTION']))},['expectedVersion','observedSupplierId','splits']);
    mutate('/:receiptId/submit','SUBMIT',{expectedVersion:POS},['expectedVersion']);
    mutate('/:receiptId/approve','APPROVE',{expectedVersion:POS,acknowledgeRecorderEligibilityChanged:{type:'boolean'}},['expectedVersion']);
    mutate('/:receiptId/review-return','REVIEW_RETURN',{expectedVersion:POS,reason:enumOf(ARRIVAL_REVIEW_RETURN_REASONS)},['expectedVersion','reason']);
  });
}
