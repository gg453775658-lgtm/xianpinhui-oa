import type { FastifyInstance,FastifyRequest,FastifyReply } from 'fastify';
import { AuthSessions, SessionUnauthorized, AuthorizationDenied,readAuthorizedHeader,listAuthorizedHeaders,type DocumentKind,type SessionChannel,type RequestContext,type LoginInput } from '@xph/db';

const SESSION_COOKIE='__Host-xph_session';
const CSRF_COOKIE='__Host-xph_csrf';
const COOKIE_AGE=8*60*60;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
export interface FixtureAuthConfig {
  readonly confirm:'ISOLATED_TEST_ONLY';
  readonly sessions:AuthSessions;
  readonly webOrigin:string;
}
function validateConfig(config:FixtureAuthConfig):void {
  if(process.env.NODE_ENV?.toLowerCase()==='production'||config.confirm!=='ISOLATED_TEST_ONLY'||!(config.sessions instanceof AuthSessions)) throw new Error('Only explicitly isolated fixture auth is supported');
  let parsed:URL;
  try {parsed=new URL(config.webOrigin);}catch{throw new Error('Invalid fixture origin');}
  if(parsed.origin!==config.webOrigin||!['http:','https:'].includes(parsed.protocol)||!['127.0.0.1','localhost'].includes(parsed.hostname)||parsed.username||parsed.password||!parsed.port) throw new Error('Fixture origin must be exact loopback origin with port');
}
function cookieValue(request:FastifyRequest,name:string):string|undefined {
  const raw=request.headers.cookie;
  if(raw===undefined) return undefined;
  if(typeof raw!=='string'||raw.length>8192) throw new SessionUnauthorized();
  const items=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
  if(items.length>1) throw new SessionUnauthorized();
  if(items.length===0) return undefined;
  const value=items[0]?.slice(name.length+1);
  if(!value||value.length!==43||!TOKEN.test(value)) throw new SessionUnauthorized();
  return value;
}
function bearerHeader(request:FastifyRequest):string|undefined {
  const value=request.headers.authorization;
  if(value===undefined) return undefined;
  if(typeof value!=='string'||!value.startsWith('Bearer ')||value.length!==50||!TOKEN.test(value.slice(7))) throw new SessionUnauthorized();
  return value.slice(7);
}
function webToken(request:FastifyRequest):string {
  if(request.headers.authorization!==undefined) throw new SessionUnauthorized();
  const value=cookieValue(request,SESSION_COOKIE);
  if(!value) throw new SessionUnauthorized();
  return value;
}
function miniToken(request:FastifyRequest):string {
  if(cookieValue(request,SESSION_COOKIE)!==undefined||cookieValue(request,CSRF_COOKIE)!==undefined) throw new SessionUnauthorized();
  const value=bearerHeader(request);
  if(!value) throw new SessionUnauthorized();
  return value;
}
export function channelOf(request:FastifyRequest):{channel:SessionChannel;token:string} {
  return request.headers.authorization!==undefined?{channel:'MINI',token:miniToken(request)}:{channel:'WEB',token:webToken(request)};
}
export function webOrigin(request:FastifyRequest,origin:string):void {
  if(request.headers.origin!==origin) throw new AuthorizationDenied();
}
export function csrf(request:FastifyRequest):string {
  const header=request.headers['x-csrf-token'],cookie=cookieValue(request,CSRF_COOKIE);
  if(typeof header!=='string'||header.length!==43||!TOKEN.test(header)||header!==cookie) throw new AuthorizationDenied();
  return header;
}
export function requireJson(request:FastifyRequest):void {
  const value=request.headers['content-type'];
  if(typeof value!=='string'||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(value)) {
    const error=new Error('JSON required') as Error&{statusCode:number};error.statusCode=415;throw error;
  }
}
function context(request:FastifyRequest):RequestContext { return {requestId:request.id,ip:request.ip}; }
function cookies(session:string,csrfToken:string):string[] {
  return [
    SESSION_COOKIE+'='+session+'; Path=/; Max-Age='+COOKIE_AGE+'; Secure; HttpOnly; SameSite=Strict',
    CSRF_COOKIE+'='+csrfToken+'; Path=/; Max-Age='+COOKIE_AGE+'; Secure; SameSite=Strict',
  ];
}
function clearCookies():string[] {
  return [SESSION_COOKIE+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict',
    CSRF_COOKIE+'=; Path=/; Max-Age=0; Secure; SameSite=Strict'];
}
function rejected(reply:FastifyReply,request:FastifyRequest,status:401|429) {
  if(status===429) reply.header('retry-after','300');
  return reply.code(status).send({code:status===401?'UNAUTHENTICATED':'RATE_LIMITED',message:status===401?'Unauthenticated':'Retry later',requestId:request.id});
}
const loginBody={type:'object',additionalProperties:false,required:['orgCode','login','password'],properties:{
  orgCode:{type:'string',minLength:1,maxLength:64},login:{type:'string',minLength:1,maxLength:64},
  password:{type:'string',minLength:1,maxLength:256},
}} as const;
const emptyBody={type:'object',additionalProperties:false,properties:{}} as const;
const querySchema={type:'object',additionalProperties:false,required:['kind','projectId'],properties:{
  kind:{type:'string',enum:['PURCHASE_ORDER','SALES_ORDER']},projectId:{type:'string',pattern:UUID_PATTERN,minLength:36,maxLength:36},
  limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:{type:'string',pattern:UUID_PATTERN,minLength:36,maxLength:36},
}} as const;
interface HeaderQuery { kind:DocumentKind;projectId:string;limit?:string;after?:string }
export function pageLimit(raw:string|undefined):number {
  const limit=raw===undefined?20:Number(raw);
  if(!Number.isInteger(limit)||limit<1||limit>200) {
    const error=new Error('Invalid limit') as Error&{statusCode:number};error.statusCode=400;throw error;
  }
  return limit;
}
/** Spreadsheet-safe text cells; canonical decimal-integer output stays literal numeric data. */
function csvText(value:unknown):string {
  if(typeof value!=='string') throw new Error('Unexpected CSV field');
  const text=/^[\t\r\n\s]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
  return '"'+text.replaceAll('"','""')+'"';
}
function csvVersion(value:unknown):string {
  if(typeof value!=='string'||!(/^(?:0|[1-9][0-9]*)$/).test(value)||value.length>10) throw new Error('Invalid version data');
  return value;
}
export function renderHeaderCsv(items:ReadonlyArray<Readonly<Record<string,unknown>>>):string {
  if(items.length>200) throw new Error('CSV limit exceeded');
  return 'id,projectId,docNo,status,version\r\n'+items.map(row=>[csvText(row.id),csvText(row.projectId),csvText(row.docNo),csvText(row.status),csvVersion(row.version)].join(',')).join('\r\n')+(items.length?'\r\n':'');
}

/** Only wired by buildApp({fixtureAuth}) in an explicitly isolated environment. */
export function registerFixtureAuthRoutes(app:FastifyInstance,config:FixtureAuthConfig):void {
  validateConfig(config);
  const service=config.sessions;
  app.post<{Body:LoginInput}>('/api/v1/auth/web/login',{bodyLimit:2048,onRequest:async request=>{webOrigin(request,config.webOrigin);requireJson(request);},schema:{body:loginBody}},async(request,reply)=>{
    webOrigin(request,config.webOrigin);requireJson(request);
    if(request.headers.authorization!==undefined) throw new SessionUnauthorized();
    const result=await service.login('WEB',request.body,context(request));
    if(result.kind!=='ok') return rejected(reply,request,result.kind==='limited'?429:401);
    if(!result.csrf) throw new Error('Missing session-bound CSRF');
    reply.header('set-cookie',cookies(result.token,result.csrf));
    return {expiresAt:new Date(result.expiresMs).toISOString(),requestId:request.id};
  });
  app.post<{Body:LoginInput}>('/api/v1/auth/mini/login',{bodyLimit:2048,onRequest:async request=>{requireJson(request);},schema:{body:loginBody}},async(request,reply)=>{
    requireJson(request);
    if(request.headers.authorization!==undefined||cookieValue(request,SESSION_COOKIE)||cookieValue(request,CSRF_COOKIE)) throw new SessionUnauthorized();
    const result=await service.login('MINI',request.body,context(request));
    if(result.kind!=='ok') return rejected(reply,request,result.kind==='limited'?429:401);
    return {accessToken:result.token,expiresAt:new Date(result.expiresMs).toISOString(),requestId:request.id};
  });
  app.get('/api/v1/auth/web/me',async request=>({...await service.identity('WEB',webToken(request)),requestId:request.id}));
  app.get('/api/v1/auth/mini/me',async request=>({...await service.identity('MINI',miniToken(request)),requestId:request.id}));
  app.post('/api/v1/auth/web/logout',{bodyLimit:128,onRequest:async request=>{webOrigin(request,config.webOrigin);requireJson(request);},schema:{body:emptyBody}},async(request,reply)=>{
    webOrigin(request,config.webOrigin);requireJson(request);
    await service.logout('WEB',webToken(request),csrf(request),context(request));
    reply.header('set-cookie',clearCookies());
    return {requestId:request.id};
  });
  app.post('/api/v1/auth/mini/logout',{bodyLimit:128,onRequest:async request=>{requireJson(request);},schema:{body:emptyBody}},async request=>{
    requireJson(request);
    await service.logout('MINI',miniToken(request),request.headers['x-csrf-token'],context(request));
    return {requestId:request.id};
  });
  app.post('/api/v1/auth/mini/rotate',{bodyLimit:128,onRequest:async request=>{requireJson(request);},schema:{body:emptyBody}},async request=>{
    requireJson(request);
    if(request.headers['x-csrf-token']!==undefined) throw new AuthorizationDenied();
    const result=await service.rotateMini(miniToken(request),context(request));
    return {accessToken:result.token,expiresAt:new Date(result.expiresMs).toISOString(),requestId:request.id};
  });
  // A single real guarded internal read surface for both channels, not a general business workflow.
  app.get<{Querystring:HeaderQuery}>('/api/v1/core/document-headers',{schema:{querystring:querySchema}},async request=>{
    const auth=channelOf(request),query=request.query;
    const data=await service.withReadSession(auth.channel,auth.token,(tx,subject)=>listAuthorizedHeaders(tx,subject,query.kind,query.projectId,pageLimit(query.limit),query.after??''));
    return {...data,requestId:request.id};
  });
  app.get<{Querystring:HeaderQuery}>('/api/v1/core/document-headers/export',{schema:{querystring:querySchema}},async(request,reply)=>{
    const auth=channelOf(request),query=request.query;
    const data=await service.exportHeaders(auth.channel,auth.token,query.kind,query.projectId,pageLimit(query.limit),query.after??'',context(request));
    reply.type('text/csv; charset=utf-8').header('content-disposition','attachment; filename="document-headers.csv"').header('x-content-type-options','nosniff');
    return reply.send(renderHeaderCsv(data.items));
  });
  app.get<{Params:{id:string}}>('/api/v1/core/document-headers/:id',{schema:{params:{type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string',minLength:1,maxLength:64}}}}},async(request,reply)=>{
    const auth=channelOf(request);
    const header=await service.withReadSession(auth.channel,auth.token,(tx,subject)=>readAuthorizedHeader(tx,subject,request.params.id));
    if(!header) return reply.code(404).send({code:'NOT_FOUND',message:'Not found',requestId:request.id});
    return {item:header,requestId:request.id};
  });
  app.get<{Querystring:{limit?:string;cursor?:string}}>('/api/v1/core/security-audit',{schema:{querystring:{type:'object',additionalProperties:false,properties:{limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},cursor:{type:'string',minLength:1,maxLength:80,pattern:'^[A-Za-z0-9_-]+$'}}}}},async request=>{
    const auth=channelOf(request);
    return {...await service.securityAudit(auth.channel,auth.token,pageLimit(request.query.limit),request.query.cursor),requestId:request.id};
  });
}
