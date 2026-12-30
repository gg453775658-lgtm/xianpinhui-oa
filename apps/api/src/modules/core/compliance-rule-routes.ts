import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {ComplianceRules,D2Error,POLICY_REJECT_REASONS,POLICY_COST_BASES,AuthorizationDenied,type D2Session,type ComplianceOperation} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';

export const D2_UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
export const D2_POS={type:'string',minLength:1,maxLength:19,pattern:'^[1-9][0-9]{0,18}$'} as const;
const NONNEG={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const LIMIT={type:'string',pattern:'^[1-9][0-9]{0,2}$'} as const;
export const d2enumOf=(values:readonly string[])=>({type:'string',enum:values});
export function d2schemaObj(properties:Readonly<Record<string,unknown>>,required:readonly string[]=[]){return {type:'object',additionalProperties:false,properties,required};}
export const D2_EMPTY=d2schemaObj({}),D2_PAGING=d2schemaObj({limit:LIMIT,after:D2_UUID});
export type D2Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
export function d2param(r:D2Req,k:string):string{const v=r.params[k];if(typeof v!=='string')throw new D2Error(400);return v;}
export function d2session(r:FastifyRequest,config:FixtureAuthConfig,write:boolean):D2Session{
  const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();return {...a,csrfToken};
}
const params=(k:'project'|'sku'|'request')=>d2schemaObj({projectId:D2_UUID,...(k!=='project'?{skuId:D2_UUID}:{}),...(k==='request'?{rid:D2_UUID}:{})},['projectId',...(k!=='project'?['skuId']:[]),...(k==='request'?['rid']:[])]);
const enumArray=(vals:readonly string[])=>({type:'array',items:d2enumOf(vals),minItems:1,maxItems:vals.length,uniqueItems:true});
export function registerFixtureComplianceRuleRoutes(app:FastifyInstance,config:FixtureAuthConfig){
  const service=new ComplianceRules(config.sessions),prefix='/api/v1/core/projects/:projectId/compliance-rules';
  app.register(async scope=>{
    const read=(suffix:string,schema:FastifySchema,work:(r:D2Req,a:D2Session,p:string)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,d2session(r,config,false),d2param(r,'projectId')),requestId:r.id}));
    };
    read('',{params:params('project'),querystring:D2_PAGING},(r,a,p)=>service.list(a,p,pageLimit(r.query.limit),r.query.after??''));
    read('/:skuId',{params:params('sku'),querystring:D2_EMPTY},(r,a,p)=>service.list(a,p,1,'',d2param(r,'skuId')));
    read('/:skuId/requests',{params:params('sku'),querystring:D2_PAGING},(r,a,p)=>service.requests(a,p,d2param(r,'skuId'),pageLimit(r.query.limit),r.query.after??''));
    read('/:skuId/requests/:rid',{params:params('request'),querystring:D2_EMPTY},(r,a,p)=>service.requests(a,p,d2param(r,'skuId'),1,'',d2param(r,'rid')));
    const mutate=(suffix:string,op:ComplianceOperation,fields:Readonly<Record<string,unknown>>,required:readonly string[])=>{
      scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+suffix,{bodyLimit:16*1024,onRequest:async r=>{requireJson(r);},schema:{params:params(op==='REQUESTED'?'sku':'request'),querystring:D2_EMPTY,body:d2schemaObj(fields,required)}},async r=>({...await service.mutate(d2session(r,config,true),op,d2param(r,'projectId'),d2param(r,'skuId'),r.params.rid,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
    };
    mutate('/:skuId/requests','REQUESTED',{expectedVersion:NONNEG,state:d2enumOf(['ACTIVE','DISABLED']),requiredSupplierSubjectTypes:enumArray(['BUSINESS_LICENSE']),requiredManufacturerSubjectTypes:enumArray(['BUSINESS_LICENSE','SC_LICENSE']),requiredBatchTypes:enumArray(['INSPECTION_REPORT','CONFORMITY_CERTIFICATE']),minimumRemainingDays:{type:'integer',minimum:0,maximum:3660},validUntilExclusive:DATE,allowOwnedQuarantine:{type:'boolean'},costBasis:d2enumOf(POLICY_COST_BASES)},['expectedVersion','state']);
    mutate('/:skuId/requests/:rid/approve','APPROVED',{expectedVersion:NONNEG},['expectedVersion']);
    mutate('/:skuId/requests/:rid/reject','REJECTED',{expectedVersion:NONNEG,reason:d2enumOf(POLICY_REJECT_REASONS)},['expectedVersion','reason']);
  });
}
