import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {CustomerGrades,CustomerGradeError,GRADE_REJECT_REASONS,AuthorizationDenied,type GradeSession,type GradeOperation} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';
const BASE='/api/v1/core/master/customer-grades';
const ASSIGN='/api/v1/core/master/projects/:projectId/customers/:customerId';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const VERSION={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const DAY={type:'string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$',minLength:10,maxLength:10} as const;
const NULL={type:'null'} as const;
const LABEL={type:'string',minLength:1,maxLength:120} as const;
const STATE={type:'string',enum:['ACTIVE','INACTIVE']} as const;
function object(properties:Readonly<Record<string,unknown>>,required:readonly string[]=[]){return {type:'object',additionalProperties:false,properties,required};}
const EMPTY=object({});
const PAGE=object({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:UUID});
const VERSION_PAGE=object({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},afterVersion:VERSION});
const PATH_CATALOG=object({gradeId:UUID},['gradeId']);
const PATH_CATALOG_VERSION=object({gradeId:UUID,version:VERSION},['gradeId','version']);
const PATH_REQUEST=object({requestId:UUID},['requestId']);
const ASSIGN_FIELDS={projectId:UUID,customerId:UUID};
const PATH_ASSIGN=object(ASSIGN_FIELDS,['projectId','customerId']);
const PATH_ASSIGN_VERSION=object({...ASSIGN_FIELDS,version:VERSION},['projectId','customerId','version']);
const PATH_ASSIGN_REQUEST=object({...ASSIGN_FIELDS,requestId:UUID},['projectId','customerId','requestId']);
const REQUEST_CATALOG=object({expectedVersion:VERSION,code:{type:'string',minLength:1,maxLength:64},label:LABEL,status:STATE},['expectedVersion','code','label','status']);
const UPDATE_CATALOG=object({expectedVersion:VERSION,label:LABEL,status:STATE},['expectedVersion','label','status']);
const REQUEST_ASSIGN=object({expectedVersion:VERSION,expectedProjectVersion:VERSION,expectedCustomerVersion:VERSION,expectedLinkVersion:VERSION,state:{type:'string',enum:['ASSIGNED','UNASSIGNED']},gradeId:{anyOf:[UUID,NULL]},expectedGradeVersion:{anyOf:[VERSION,NULL]},validUntilExclusive:{anyOf:[DAY,NULL]}},['expectedVersion','expectedProjectVersion','expectedCustomerVersion','expectedLinkVersion','state','gradeId','expectedGradeVersion','validUntilExclusive']);
const APPROVE=object({expectedVersion:VERSION},['expectedVersion']);
const REJECT=object({expectedVersion:VERSION,reason:{type:'string',enum:GRADE_REJECT_REASONS}},['expectedVersion','reason']);
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function session(r:FastifyRequest,c:FixtureAuthConfig,write:boolean):GradeSession{
 const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,c.webOrigin),csrf(r)):r.headers['x-csrf-token'];
 if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();return {...a,csrfToken};
}
function param(r:Req,k:string){const v=r.params[k];if(typeof v!=='string')throw new CustomerGradeError(400);return v;}
const asg=(r:Req)=>CustomerGrades.assignmentScope(param(r,'projectId'),param(r,'customerId'));
const cat=(r:Req)=>CustomerGrades.catalogScope(r.params?.gradeId);
export function registerFixtureCustomerGradeRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
 const service=new CustomerGrades(config.sessions);
 app.register(async scope=>{
  const read=(url:string,schema:FastifySchema,work:(r:Req,a:GradeSession)=>Promise<Readonly<Record<string,unknown>>>)=>{
   scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(url,{exposeHeadRoute:false,schema},async r=>({...await work(r,session(r,config,false)),requestId:r.id}));
  };
  read(BASE,{querystring:PAGE},(r,a)=>service.catalogue(a,pageLimit(r.query.limit),r.query.after??''));
  read(BASE+'/:gradeId',{params:PATH_CATALOG,querystring:EMPTY},(r,a)=>service.catalogue(a,1,'',param(r,'gradeId')));
  read(BASE+'/requests',{querystring:PAGE},(r,a)=>service.requests(a,cat(r),pageLimit(r.query.limit),r.query.after??''));
  read(BASE+'/requests/:requestId',{params:PATH_REQUEST,querystring:EMPTY},(r,a)=>service.requests(a,cat(r),1,'',param(r,'requestId')));
  read(BASE+'/:gradeId/versions',{params:PATH_CATALOG,querystring:VERSION_PAGE},(r,a)=>service.versions(a,cat(r),pageLimit(r.query.limit),r.query.afterVersion??''));
  read(BASE+'/:gradeId/versions/:version',{params:PATH_CATALOG_VERSION,querystring:EMPTY},(r,a)=>service.versions(a,cat(r),1,'',param(r,'version')));
  read(ASSIGN+'/grade',{params:PATH_ASSIGN,querystring:EMPTY},(r,a)=>service.effective(a,param(r,'projectId'),param(r,'customerId')));
  read(ASSIGN+'/grade-versions',{params:PATH_ASSIGN,querystring:VERSION_PAGE},(r,a)=>service.versions(a,asg(r),pageLimit(r.query.limit),r.query.afterVersion??''));
  read(ASSIGN+'/grade-versions/:version',{params:PATH_ASSIGN_VERSION,querystring:EMPTY},(r,a)=>service.versions(a,asg(r),1,'',param(r,'version')));
  read(ASSIGN+'/grade-requests',{params:PATH_ASSIGN,querystring:PAGE},(r,a)=>service.requests(a,asg(r),pageLimit(r.query.limit),r.query.after??''));
  read(ASSIGN+'/grade-requests/:requestId',{params:PATH_ASSIGN_REQUEST,querystring:EMPTY},(r,a)=>service.requests(a,asg(r),1,'',param(r,'requestId')));
  const mutate=(url:string,params:Readonly<Record<string,unknown>>,body:Readonly<Record<string,unknown>>,op:GradeOperation,make:(r:Req)=>ReturnType<typeof cat>)=>{
   scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(url,{bodyLimit:4096,onRequest:async r=>{requireJson(r);},schema:{params,querystring:EMPTY,body}},async r=>({...await service.change(session(r,config,true),make(r),op,r.params?.requestId,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
  };
  mutate(BASE+'/requests',EMPTY,REQUEST_CATALOG,'REQUESTED',cat);
  mutate(BASE+'/:gradeId/requests',PATH_CATALOG,UPDATE_CATALOG,'REQUESTED',cat);
  mutate(BASE+'/requests/:requestId/approve',PATH_REQUEST,APPROVE,'APPROVED',cat);
  mutate(BASE+'/requests/:requestId/reject',PATH_REQUEST,REJECT,'REJECTED',cat);
  mutate(ASSIGN+'/grade-requests',PATH_ASSIGN,REQUEST_ASSIGN,'REQUESTED',asg);
  mutate(ASSIGN+'/grade-requests/:requestId/approve',PATH_ASSIGN_REQUEST,APPROVE,'APPROVED',asg);
  mutate(ASSIGN+'/grade-requests/:requestId/reject',PATH_ASSIGN_REQUEST,REJECT,'REJECTED',asg);
 });
}
