import type { FastifyInstance,FastifyRequest } from 'fastify';
import { executeMasterCommand,MasterError,isUniqueViolation,readMasterProject,listMasterProjects,listMasterCustomers,listProjectCustomers,readProjectCustomer,listMasterProjectLinks,readMasterProjectLink,type MasterOperation } from '@xph/db';
import { type FixtureAuthConfig,channelOf,webOrigin,csrf,requireJson,pageLimit } from './auth-routes.js';

const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const CODE={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'} as const;
const NAME={type:'string',minLength:1,maxLength:120} as const;
const STATUS={type:'string',enum:['ACTIVE','INACTIVE']} as const;
const KIND={type:'string',enum:['BUSINESS','COMMON_POOL','OVERHEAD']} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const UNTIL={anyOf:[DATE,{type:'null'}]} as const;
const VERSION={type:'string',pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
const PROJ={name:NAME,kind:KIND,status:STATUS,validFrom:DATE,validUntilExclusive:UNTIL};
const LINK={status:STATUS,validFrom:DATE,validUntilExclusive:UNTIL};
const querystring={type:'object',additionalProperties:false,properties:{limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:UUID}} as const;
const emptyQuery={type:'object',additionalProperties:false,properties:{}} as const;
const singleParam={type:'object',additionalProperties:false,required:['id'],properties:{id:UUID}} as const;
const scopedParam={type:'object',additionalProperties:false,required:['projectId'],properties:{projectId:UUID}} as const;
const scopedCustomerParam={type:'object',additionalProperties:false,required:['projectId','customerId'],properties:{projectId:UUID,customerId:UUID}} as const;
const linkParam={type:'object',additionalProperties:false,required:['id','customerId'],properties:{id:UUID,customerId:UUID}} as const;
type PageQuery={limit?:string;after?:string};
type Params={id:string};
type CustomerParams={projectId:string;customerId:string};

async function mutate(config:FixtureAuthConfig,request:FastifyRequest,op:MasterOperation,target:{projectId?:string;customerId?:string}){
  const auth=channelOf(request);
  const csrfToken=auth.channel==='WEB'?(webOrigin(request,config.webOrigin),csrf(request)):request.headers['x-csrf-token'];
  const execute=()=>config.sessions.withWriteSession(auth.channel,auth.token,csrfToken,(tx,subject)=>executeMasterCommand(tx,subject,op,target,request.body,request.headers['idempotency-key'],request.id));
  try {return {...await execute(),requestId:request.id};}
  catch(error){
    // PG can race on a unique key even in SERIALIZABLE. Reacquire the session
    // and permissions and inspect the committed command before classifying.
    if(!isUniqueViolation(error))throw error;
    try{return {...await execute(),requestId:request.id};}
    catch(second){if(isUniqueViolation(second))throw new MasterError(409);throw second;}
  }
}
const jsonOnly=async(request:FastifyRequest)=>{requireJson(request);};

/** Only registered after existing fixture auth config validation. No default/production routes. */
export function registerFixtureMasterRoutes(app:FastifyInstance,config:FixtureAuthConfig):void {
  const service=config.sessions,base='/api/v1/core/master';
  app.get<{Querystring:PageQuery}>(base+'/projects',{schema:{querystring}},async request=>{
    const a=channelOf(request),q=request.query;
    return {...await service.withReadSession(a.channel,a.token,(tx,s)=>listMasterProjects(tx,s,pageLimit(q.limit),q.after??'')),requestId:request.id};
  });
  app.get<{Params:Params}>(base+'/projects/:id',{schema:{params:singleParam,querystring:emptyQuery}},async request=>{
    const a=channelOf(request);
    return {item:await service.withReadSession(a.channel,a.token,(tx,s)=>readMasterProject(tx,s,request.params.id)),requestId:request.id};
  });
  app.get<{Params:{projectId:string};Querystring:PageQuery}>(base+'/projects/:projectId/customers',{schema:{params:scopedParam,querystring}},async request=>{
    const a=channelOf(request),q=request.query;
    return {...await service.withReadSession(a.channel,a.token,(tx,s)=>listProjectCustomers(tx,s,request.params.projectId,pageLimit(q.limit),q.after??'')),requestId:request.id};
  });
  app.get<{Params:CustomerParams}>(base+'/projects/:projectId/customers/:customerId',{schema:{params:scopedCustomerParam,querystring:emptyQuery}},async request=>{
    const a=channelOf(request),p=request.params;
    return {item:await service.withReadSession(a.channel,a.token,(tx,s)=>readProjectCustomer(tx,s,p.projectId,p.customerId)),requestId:request.id};
  });
  app.get<{Params:Params;Querystring:PageQuery}>(base+'/projects/:id/customer-links',{schema:{params:singleParam,querystring}},async request=>{
    const a=channelOf(request),q=request.query;
    return {...await service.withReadSession(a.channel,a.token,(tx,s)=>listMasterProjectLinks(tx,s,request.params.id,pageLimit(q.limit),q.after??'')),requestId:request.id};
  });
  app.get<{Params:{id:string;customerId:string}}>(base+'/projects/:id/customer-links/:customerId',{schema:{params:linkParam,querystring:emptyQuery}},async request=>{
    const a=channelOf(request),p=request.params;
    return {item:await service.withReadSession(a.channel,a.token,(tx,s)=>readMasterProjectLink(tx,s,p.id,p.customerId)),requestId:request.id};
  });
  app.get<{Querystring:PageQuery}>(base+'/customers',{schema:{querystring}},async request=>{
    const a=channelOf(request),q=request.query;
    return {...await service.withReadSession(a.channel,a.token,(tx,s)=>listMasterCustomers(tx,s,pageLimit(q.limit),q.after??'')),requestId:request.id};
  });
  app.post(base+'/projects',{bodyLimit:8192,onRequest:jsonOnly,schema:{querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['code','name','kind','status','validFrom','validUntilExclusive'],properties:{code:CODE,...PROJ}}}},async request=>mutate(config,request,'PROJECT_CREATE',{}));
  app.patch<{Params:Params}>(base+'/projects/:id',{bodyLimit:8192,onRequest:jsonOnly,schema:{params:singleParam,querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['expectedVersion'],minProperties:2,properties:{expectedVersion:VERSION,...PROJ}}}},async request=>mutate(config,request,'PROJECT_PATCH',{projectId:request.params.id}));
  app.post(base+'/customers',{bodyLimit:8192,onRequest:jsonOnly,schema:{querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['code','name','status'],properties:{code:CODE,name:NAME,status:STATUS}}}},async request=>mutate(config,request,'CUSTOMER_CREATE',{}));
  app.patch<{Params:Params}>(base+'/customers/:id',{bodyLimit:8192,onRequest:jsonOnly,schema:{params:singleParam,querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['expectedVersion'],minProperties:2,properties:{expectedVersion:VERSION,name:NAME,status:STATUS}}}},async request=>mutate(config,request,'CUSTOMER_PATCH',{customerId:request.params.id}));
  app.post<{Params:Params}>(base+'/projects/:id/customer-links',{bodyLimit:8192,onRequest:jsonOnly,schema:{params:singleParam,querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['customerId','status','validFrom','validUntilExclusive'],properties:{customerId:UUID,...LINK}}}},async request=>mutate(config,request,'LINK_CREATE',{projectId:request.params.id}));
  app.patch<{Params:{id:string;customerId:string}}>(base+'/projects/:id/customer-links/:customerId',{bodyLimit:8192,onRequest:jsonOnly,schema:{params:linkParam,querystring:emptyQuery,body:{type:'object',additionalProperties:false,required:['expectedVersion'],minProperties:2,properties:{expectedVersion:VERSION,...LINK}}}},async request=>mutate(config,request,'LINK_PATCH',{projectId:request.params.id,customerId:request.params.customerId}));
}
