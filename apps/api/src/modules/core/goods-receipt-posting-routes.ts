import type {FastifyInstance,FastifySchema} from 'fastify';
import {GoodsReceiptPosting,D2Error,EvidenceError,type D2Session,type EvidenceFixtureStore} from '@xph/db';
import {requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
import {D2_UUID,D2_POS,D2_EMPTY,D2_PAGING,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const NONNEG={type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'};
const params=(warehouse:boolean,detail:boolean)=>d2schemaObj({projectId:D2_UUID,...(warehouse?{warehouseId:D2_UUID}:{}),...(detail?{id:D2_UUID}:{})},['projectId',...(warehouse?['warehouseId']:[]),...(detail?['id']:[])]);
export function registerFixtureGoodsReceiptPostingRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
  const service=new GoodsReceiptPosting(config.sessions,store),p='/api/v1/core/projects/:projectId',w=p+'/warehouses/:warehouseId';
  app.register(async scope=>{
    const read=(path:string,schema:FastifySchema,work:(r:D2Req,a:D2Session)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(path,{exposeHeadRoute:false,schema},async r=>({...await work(r,d2session(r,config,false)),requestId:r.id}));
    };
    for(const [url,kind] of [['goods-receipt-sources','sources'],['goods-receipts','receipts'],['inventory-layers','inventory']] as const){
      const path=w+'/'+url;
      read(path,{params:params(true,false),querystring:D2_PAGING},(r,a)=>service.list(a,kind,d2param(r,'projectId'),d2param(r,'warehouseId'),pageLimit(r.query.limit),r.query.after??''));
      read(path+'/:id',{params:params(true,true),querystring:D2_EMPTY},(r,a)=>service.list(a,kind,d2param(r,'projectId'),d2param(r,'warehouseId'),1,'',d2param(r,'id')));
    }
    read(p+'/payables',{params:params(false,false),querystring:D2_PAGING},(r,a)=>service.payables(a,d2param(r,'projectId'),pageLimit(r.query.limit),r.query.after??''));
    read(p+'/payables/:id',{params:params(false,true),querystring:D2_EMPTY},(r,a)=>service.payables(a,d2param(r,'projectId'),1,'',d2param(r,'id')));
    scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(w+'/goods-receipts',{bodyLimit:16*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(true,false),querystring:D2_EMPTY,body:d2schemaObj({dispositionId:D2_UUID,expectedApprovalVersion:D2_POS,qtyE3:D2_POS,expectedPostedQtyE3:NONNEG},['dispositionId','expectedApprovalVersion','qtyE3','expectedPostedQtyE3'])}},async(r,reply)=>{
      try{return {...await service.post(d2session(r,config,true),d2param(r,'projectId'),d2param(r,'warehouseId'),r.body,r.headers['idempotency-key'],r.id),requestId:r.id};}
      catch(e){if((e instanceof EvidenceError||e instanceof D2Error)&&e.statusCode===503)return reply.code(503).send({code:'EVIDENCE_UNAVAILABLE',message:'Evidence verification unavailable',requestId:r.id});throw e;}
    });
  });
}
