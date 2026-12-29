import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {EvidenceRegister,EVIDENCE_TYPES,EVIDENCE_SCOPES,EVIDENCE_REJECT_REASONS,EVIDENCE_REVOKE_REASONS,EvidenceError,AuthorizationDenied,type EvidenceRegisterOperation,type EvidenceFixtureStore,type EvidenceSession} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const POS={type:'string',minLength:1,maxLength:19,pattern:'^[1-9][0-9]{0,18}$'} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const nullable=(value:Readonly<Record<string,unknown>>)=>({anyOf:[value,{type:'null'}]});
const text=(maxLength:number)=>({type:'string',minLength:1,maxLength});
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
const LIMIT={type:'string',pattern:'^[1-9][0-9]{0,2}$'} as const;
const TYPE={type:'string',enum:EVIDENCE_TYPES} as const;
const details={attachmentId:UUID,documentNo:text(120),issuer:text(120),issuedOn:nullable(DATE),validFrom:nullable(DATE),endDate:nullable(DATE),endBoundary:nullable({type:'string',enum:['INCLUSIVE_DATE','EXCLUSIVE_DATE']}),applicableScope:text(500)};
const requiredDetails=['attachmentId','documentNo','issuer','issuedOn','applicableScope'] as const;
const create={scopeKind:{type:'string',enum:EVIDENCE_SCOPES},type:TYPE,supplierId:UUID,manufacturerId:nullable(UUID),skuId:nullable(UUID),batchNo:nullable(text(128)),productionDate:nullable(DATE),...details};
function body(properties:Readonly<Record<string,unknown>>,required:readonly string[]){
  return {type:'object',additionalProperties:false,properties,required};
}
function params(level:1|2|3){
  return {type:'object',additionalProperties:false,required:level===1?['projectId']:level===2?['projectId','recordId']:['projectId','recordId','version'],properties:level===1?{projectId:UUID}:level===2?{projectId:UUID,recordId:UUID}:{projectId:UUID,recordId:UUID,version:POS}};
}
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function val(r:Req,key:string):string{const value=r.params[key];if(typeof value!=='string')throw new EvidenceError(400);return value;}
function session(r:FastifyRequest,config:FixtureAuthConfig,write:boolean):EvidenceSession {
  const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();
  return {...a,csrfToken};
}
export function registerFixtureEvidenceRegisterRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore):void{
  const service=new EvidenceRegister(config.sessions,store);
  app.register(async scope=>{
    scope.setErrorHandler((error,request,reply)=>{
      if(error instanceof EvidenceError&&error.statusCode===503)return reply.code(503).send({code:'EVIDENCE_UNAVAILABLE',message:'Evidence unavailable',requestId:request.id});
      throw error;
    });
    const base='/api/v1/core/projects/:projectId/evidence-records';
    const page={type:'object',additionalProperties:false,properties:{limit:LIMIT,after:UUID,type:TYPE}} as const;
    const versionsPage={type:'object',additionalProperties:false,properties:{limit:LIMIT,afterVersion:{type:'string',pattern:'^(0|[1-9][0-9]{0,18})$',maxLength:19}}} as const;
    const read=(suffix:string,schema:FastifySchema,work:(r:Req,a:EvidenceSession)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,session(r,config,false)),requestId:r.id}));
    };
    read('',{params:params(1),querystring:page},(r,a)=>service.list(a,val(r,'projectId'),pageLimit(r.query.limit),r.query.after??'',r.query.type));
    read('/:recordId',{params:params(2),querystring:EMPTY},(r,a)=>service.latest(a,val(r,'projectId'),val(r,'recordId')));
    read('/:recordId/versions',{params:params(2),querystring:versionsPage},(r,a)=>service.versions(a,val(r,'projectId'),val(r,'recordId'),pageLimit(r.query.limit),r.query.afterVersion??'0'));
    read('/:recordId/versions/:version',{params:params(3),querystring:EMPTY},(r,a)=>service.version(a,val(r,'projectId'),val(r,'recordId'),val(r,'version')));
    const mutate=(suffix:string,level:1|2|3,operation:EvidenceRegisterOperation,properties:Readonly<Record<string,unknown>>,required:readonly string[])=>{
      scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+suffix,{
        bodyLimit:16384,onRequest:async r=>{requireJson(r);},
        schema:{params:params(level),querystring:EMPTY,body:body(properties,required)},
      },async r=>({...await service.mutate(session(r,config,true),operation,val(r,'projectId'),r.params.recordId,r.params.version,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
    };
    mutate('',1,'CREATE',create,['scopeKind','type','supplierId',...requiredDetails]);
    mutate('/:recordId/versions',2,'APPEND',{expectedRevision:POS,expectedLatestVersion:POS,...details},['expectedRevision','expectedLatestVersion',...requiredDetails]);
    mutate('/:recordId/versions/:version/submit',3,'SUBMIT',{expectedRevision:POS},['expectedRevision']);
    mutate('/:recordId/versions/:version/approve',3,'APPROVE',{expectedRevision:POS},['expectedRevision']);
    mutate('/:recordId/versions/:version/reject',3,'REJECT',{expectedRevision:POS,reason:{type:'string',enum:EVIDENCE_REJECT_REASONS}},['expectedRevision','reason']);
    mutate('/:recordId/versions/:version/revoke',3,'REVOKE',{expectedRevision:POS,reason:{type:'string',enum:EVIDENCE_REVOKE_REASONS}},['expectedRevision','reason']);
    scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+'/:recordId/versions/:version/download',{exposeHeadRoute:false,schema:{params:params(3),querystring:EMPTY}},async(r,reply)=>{
      if(r.headers.range!==undefined)throw new EvidenceError(400);
      const result=await service.download(session(r,config,false),val(r,'projectId'),val(r,'recordId'),val(r,'version'),r.id);
      return reply.header('x-content-type-options','nosniff').header('content-disposition','attachment; filename="evidence-record-'+result.id+'.bin"').type('application/octet-stream').send(result.bytes);
    });
  });
}
