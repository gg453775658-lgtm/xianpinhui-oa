import type {FastifyInstance,FastifySchema} from 'fastify';
import {ReceiptDispositions,DISPOSITION_TARGETS,DISPOSITION_REASONS,TITLE_PROOF_KINDS,PHYSICAL_CHECK,POLICY_SLOTS,D2Error,EvidenceError,type D2Session,type DispositionOperation,type EvidenceFixtureStore} from '@xph/db';
import {requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
import {D2_UUID,D2_POS,D2_EMPTY,D2_PAGING,d2enumOf,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const params=(k:'scope'|'source'|'disposition')=>d2schemaObj({projectId:D2_UUID,warehouseId:D2_UUID,...(k==='source'?{receiptId:D2_UUID}:k==='disposition'?{did:D2_UUID}:{})},['projectId','warehouseId',...(k==='source'?['receiptId']:k==='disposition'?['did']:[])]);
const ref=d2schemaObj({slot:d2enumOf(POLICY_SLOTS),recordId:D2_UUID,version:D2_POS},['slot','recordId','version']);
export function registerFixtureReceiptDispositionRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
  const service=new ReceiptDispositions(config.sessions,store),prefix='/api/v1/core/projects/:projectId/warehouses/:warehouseId/receipt-dispositions';
  app.register(async scope=>{
    const read=(suffix:string,schema:FastifySchema,work:(r:D2Req,a:D2Session,p:string,w:string)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,d2session(r,config,false),d2param(r,'projectId'),d2param(r,'warehouseId')),requestId:r.id}));
    };
    scope.get<{Querystring:Record<string,string>}>('/api/v1/core/my/receipt-quality-tasks',{exposeHeadRoute:false,schema:{querystring:D2_PAGING}},async(r,reply)=>{
      try{return {...await service.myQualityTasks(d2session(r,config,false),pageLimit(r.query.limit??'50'),r.query.after??''),requestId:r.id};}
      catch(e){if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'RECEIPT_QUALITY_TASKS_UNAVAILABLE',message:'Receipt quality tasks unavailable',requestId:r.id});throw e;}
    });
    read('',{params:params('scope'),querystring:D2_PAGING},(r,a,p,w)=>service.list(a,p,w,pageLimit(r.query.limit),r.query.after??''));
    read('/sources/:receiptId',{params:params('source'),querystring:D2_EMPTY},(r,a,p,w)=>service.source(a,p,w,d2param(r,'receiptId')));
    read('/sources/:receiptId/splits/:splitId/evidence-options',{
      params:d2schemaObj({projectId:D2_UUID,warehouseId:D2_UUID,receiptId:D2_UUID,splitId:D2_UUID},['projectId','warehouseId','receiptId','splitId']),
      querystring:d2schemaObj({contentVersion:D2_POS},['contentVersion'])
    },(r,a,p,w)=>service.evidenceOptions(a,p,w,d2param(r,'receiptId'),d2param(r,'splitId'),r.query.contentVersion));
    read('/:did',{params:params('disposition'),querystring:D2_EMPTY},(r,a,p,w)=>service.list(a,p,w,1,'',d2param(r,'did')));
    const mutate=(suffix:string,op:DispositionOperation,fields:Readonly<Record<string,unknown>>,required:readonly string[])=>{
      scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+suffix,{bodyLimit:16*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(op==='SUBMITTED'?'scope':'disposition'),querystring:D2_EMPTY,body:d2schemaObj(fields,required)}},async(r,reply)=>{
        try{return {...await service.mutate(d2session(r,config,true),op,d2param(r,'projectId'),d2param(r,'warehouseId'),r.params.did,r.body,r.headers['idempotency-key'],r.id),requestId:r.id};}
        catch(e){if((e instanceof EvidenceError||e instanceof D2Error)&&e.statusCode===503)return reply.code(503).send({code:'EVIDENCE_UNAVAILABLE',message:'Evidence verification unavailable',requestId:r.id});throw e;}
      });
    };
    mutate('','SUBMITTED',{receiptId:D2_UUID,contentVersion:D2_POS,splitId:D2_UUID,qtyE3:D2_POS,target:d2enumOf(DISPOSITION_TARGETS),expectedPolicyVersion:D2_POS,evidenceRefs:{type:'array',maxItems:5,items:ref},rejectionReason:d2enumOf(DISPOSITION_REASONS)},['receiptId','contentVersion','splitId','qtyE3','target']);
    mutate('/:did/quality-review','QUALITY_REVIEWED',{expectedVersion:D2_POS,physicalCheck:d2enumOf([PHYSICAL_CHECK])},['expectedVersion','physicalCheck']);
    mutate('/:did/finance-review','FINANCE_REVIEWED',{expectedVersion:D2_POS,titleAndCostConfirmed:{type:'boolean'},proofKind:d2enumOf(TITLE_PROOF_KINDS),proofRef:{type:'string',minLength:1,maxLength:128,pattern:'^[A-Za-z0-9][A-Za-z0-9_.:-]*$'},attachmentId:D2_UUID},['expectedVersion','titleAndCostConfirmed','proofKind','proofRef','attachmentId']);
    mutate('/:did/approve','APPROVED',{expectedVersion:D2_POS},['expectedVersion']);
    mutate('/:did/reject','REJECTED',{expectedVersion:D2_POS,reason:d2enumOf(DISPOSITION_REASONS)},['expectedVersion','reason']);
  });
}
