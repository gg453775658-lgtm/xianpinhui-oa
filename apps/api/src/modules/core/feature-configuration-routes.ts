import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {FeatureConfiguration,FeatureConfigError,FEATURE_REJECT_REASONS,AuthorizationDenied,ROLE_CODES,type FeatureOperation,type FeatureSession} from '@xph/db';
import {channelOf,webOrigin,csrf,requireJson,pageLimit,type FixtureAuthConfig} from './auth-routes.js';

const BASE='/api/v1/core/features';
const KEY={type:'string',minLength:1,maxLength:80} as const;
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const VERSION={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'} as const;
function object(properties:Readonly<Record<string,unknown>>,required:readonly string[]=[]){return {type:'object',additionalProperties:false,properties,required};}
const EMPTY=object({});
const PATH=object({key:KEY},['key']),OBJECT=object({key:KEY,id:UUID},['key','id']);
function session(r:FastifyRequest,c:FixtureAuthConfig,write:boolean):FeatureSession{
  const a=channelOf(r),csrfToken=write&&a.channel==='WEB'?(webOrigin(r,c.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(a.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();
  return {...a,csrfToken};
}
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function param(r:Req,k:string){const v=r.params[k];if(typeof v!=='string')throw new FeatureConfigError(400);return v;}
export function registerFixtureFeatureConfigurationRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=new FeatureConfiguration(config.sessions);
  app.register(async scope=>{
    const read=(suffix:string,schema:FastifySchema,work:(r:Req,a:FeatureSession)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scope.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(BASE+suffix,{exposeHeadRoute:false,schema},async r=>({...await work(r,session(r,config,false)),requestId:r.id}));
    };
    read('/me',{querystring:EMPTY},(_r,a)=>service.me(a));
    read('',{querystring:EMPTY},(_r,a)=>service.list(a));
    read('/:key',{params:PATH,querystring:EMPTY},(r,a)=>service.list(a,param(r,'key')));
    read('/:key/requests',{params:PATH,querystring:object({limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:UUID})},(r,a)=>service.requests(a,param(r,'key'),pageLimit(r.query.limit),r.query.after??''));
    read('/:key/requests/:id',{params:OBJECT,querystring:EMPTY},(r,a)=>service.requests(a,param(r,'key'),1,'',param(r,'id')));
    const mutate=(suffix:string,op:FeatureOperation,body:Readonly<Record<string,unknown>>)=>scope.post<{Params:Record<string,string>;Querystring:Record<string,string>}>(BASE+suffix,{
      bodyLimit:4096,onRequest:async r=>{requireJson(r);},schema:{params:op==='REQUESTED'?PATH:OBJECT,querystring:EMPTY,body},
    },async r=>({...await service.mutate(session(r,config,true),op,param(r,'key'),r.params.id,r.body,r.headers['idempotency-key'],r.id),requestId:r.id}));
    mutate('/:key/requests','REQUESTED',object({expectedVersion:VERSION,state:{type:'string',enum:['DISABLED','ENABLED','DRAINING']},allowedRoles:{type:'array',maxItems:6,items:{type:'string',enum:ROLE_CODES},uniqueItems:true}},['expectedVersion','state','allowedRoles']));
    mutate('/:key/requests/:id/approve','APPROVED',object({expectedVersion:VERSION},['expectedVersion']));
    mutate('/:key/requests/:id/reject','REJECTED',object({expectedVersion:VERSION,reason:{type:'string',enum:FEATURE_REJECT_REASONS}},['expectedVersion','reason']));
  });
}
