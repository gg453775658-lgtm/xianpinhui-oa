import type { FastifyInstance,FastifyRequest,FastifySchema } from 'fastify';
import { MasterError,isUniqueViolation,executeSkuCommand,listOwnedSkus,readOwnedSku,listOwnedUnits,readOwnedUnit,listOwnedUnitVersions,readOwnedUnitVersion,listOwnedSkuLinks,readOwnedSkuLink,listProjectSkus,readProjectSku,listProjectUnits,readProjectUnit,convertProjectQuantity,type SkuOperation,type Transaction,type AuthenticatedSubject } from '@xph/db';
import { type FixtureAuthConfig,channelOf,webOrigin,csrf,requireJson,pageLimit } from './auth-routes.js';

const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const CODE={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'} as const;
const NAME={type:'string',minLength:1,maxLength:120} as const;
const SPEC={type:'string',maxLength:200} as const;
const STATUS={type:'string',enum:['ACTIVE','INACTIVE']} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const UNTIL={anyOf:[DATE,{type:'null'}]} as const;
// Bound request length here, and validate positive int64 and overflow in the exact domain.
const INTEGER={type:'string',maxLength:64,pattern:'^(0|[1-9][0-9]*)$'} as const;
const LIMIT={type:'string',pattern:'^[1-9][0-9]{0,2}$'} as const;
const PAGE={type:'object',additionalProperties:false,properties:{limit:LIMIT,after:UUID}} as const;
const VERSION_PAGE={type:'object',additionalProperties:false,properties:{limit:LIMIT,afterVersion:INTEGER}} as const;
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
const CONVERSION={type:'object',additionalProperties:false,required:['qtyE3','expectedUnitVersion'],properties:{qtyE3:INTEGER,expectedUnitVersion:INTEGER}} as const;
const RATE={effectiveFrom:DATE,numerator:INTEGER,denominator:INTEGER};
const LINK={status:STATUS,validFrom:DATE,validUntilExclusive:UNTIL};
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function params(keys:readonly string[],version=false){return {type:'object',additionalProperties:false,required:keys,properties:Object.fromEntries(keys.map(k=>[k,k==='version'&&version?INTEGER:UUID]))};}
function key(request:Req,name:string):string{const v=request.params[name];if(typeof v!=='string')throw new MasterError(400);return v;}
function listing(request:Req):[number,string]{return [pageLimit(request.query.limit),request.query.after??''];}
function body(properties:Record<string,unknown>,required:readonly string[],minProperties?:number){return {type:'object',additionalProperties:false,properties,required,...(minProperties?{minProperties}:{})};}
const jsonOnly=async(request:FastifyRequest)=>{requireJson(request);};

export function registerFixtureSkuRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=config.sessions,base='/api/v1/core/master';
  const read=(path:string,schema:FastifySchema,work:(tx:Transaction,s:AuthenticatedSubject,r:Req)=>Promise<Record<string,unknown>>)=>{
    app.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+path,{schema},async request=>{
      const auth=channelOf(request);return {...await service.withReadSession(auth.channel,auth.token,(tx,s)=>work(tx,s,request)),requestId:request.id};
    });
  };
  const mutate=(method:'POST'|'PATCH',path:string,keys:readonly string[],schemaBody:ReturnType<typeof body>,op:SkuOperation,target:(r:Req)=>{skuId?:string;unitId?:string;projectId?:string})=>{
    app.route<{Params:Record<string,string>;Querystring:Record<string,string>}>({method,url:base+path,bodyLimit:8192,onRequest:jsonOnly,schema:{...(keys.length?{params:params(keys)}:{}),querystring:EMPTY,body:schemaBody},handler:async request=>{
      const auth=channelOf(request),csrfToken=auth.channel==='WEB'?(webOrigin(request,config.webOrigin),csrf(request)):request.headers['x-csrf-token'];
      const execute=()=>service.withWriteSession(auth.channel,auth.token,csrfToken,(tx,s)=>executeSkuCommand(tx,s,op,target(request),request.body,request.headers['idempotency-key'],request.id));
      try{return {...await execute(),requestId:request.id};}
      catch(error){if(!isUniqueViolation(error))throw error;try{return {...await execute(),requestId:request.id};}catch(second){if(isUniqueViolation(second))throw new MasterError(409);throw second;}}
    }});
  };
  read('/skus',{querystring:PAGE},(tx,s,r)=>listOwnedSkus(tx,s,...listing(r)));
  read('/skus/:id',{params:params(['id']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedSku(tx,s,key(r,'id'))}));
  read('/skus/:id/units',{params:params(['id']),querystring:PAGE},(tx,s,r)=>listOwnedUnits(tx,s,key(r,'id'),...listing(r)));
  read('/skus/:id/units/:unitId',{params:params(['id','unitId']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedUnit(tx,s,key(r,'id'),key(r,'unitId'))}));
  read('/skus/:id/units/:unitId/versions',{params:params(['id','unitId']),querystring:VERSION_PAGE},(tx,s,r)=>listOwnedUnitVersions(tx,s,key(r,'id'),key(r,'unitId'),pageLimit(r.query.limit),r.query.afterVersion??'0'));
  read('/skus/:id/units/:unitId/versions/:version',{params:params(['id','unitId','version'],true),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedUnitVersion(tx,s,key(r,'id'),key(r,'unitId'),key(r,'version'))}));
  read('/projects/:id/sku-links',{params:params(['id']),querystring:PAGE},(tx,s,r)=>listOwnedSkuLinks(tx,s,key(r,'id'),...listing(r)));
  read('/projects/:id/sku-links/:skuId',{params:params(['id','skuId']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedSkuLink(tx,s,key(r,'id'),key(r,'skuId'))}));
  read('/projects/:projectId/skus',{params:params(['projectId']),querystring:PAGE},(tx,s,r)=>listProjectSkus(tx,s,key(r,'projectId'),...listing(r)));
  read('/projects/:projectId/skus/:skuId',{params:params(['projectId','skuId']),querystring:EMPTY},async(tx,s,r)=>({item:await readProjectSku(tx,s,key(r,'projectId'),key(r,'skuId'))}));
  read('/projects/:projectId/skus/:skuId/units',{params:params(['projectId','skuId']),querystring:PAGE},(tx,s,r)=>listProjectUnits(tx,s,key(r,'projectId'),key(r,'skuId'),...listing(r)));
  read('/projects/:projectId/skus/:skuId/units/:unitId',{params:params(['projectId','skuId','unitId']),querystring:EMPTY},async(tx,s,r)=>({item:await readProjectUnit(tx,s,key(r,'projectId'),key(r,'skuId'),key(r,'unitId'))}));
  read('/projects/:projectId/skus/:skuId/units/:unitId/conversion',{params:params(['projectId','skuId','unitId']),querystring:CONVERSION},(tx,s,r)=>convertProjectQuantity(tx,s,key(r,'projectId'),key(r,'skuId'),key(r,'unitId'),r.query.qtyE3,r.query.expectedUnitVersion));
  const skuFields={code:CODE,name:NAME,spec:SPEC,status:STATUS,baseUnitCode:CODE,baseUnitName:NAME,baseUnitEffectiveFrom:DATE};
  mutate('POST','/skus',[],body(skuFields,Object.keys(skuFields)),'SKU_CREATE',()=>({}));
  mutate('PATCH','/skus/:id',['id'],body({expectedVersion:INTEGER,name:NAME,spec:SPEC,status:STATUS},['expectedVersion'],2),'SKU_PATCH',r=>({skuId:key(r,'id')}));
  const unitFields={code:CODE,name:NAME,status:STATUS,...RATE};
  mutate('POST','/skus/:id/units',['id'],body(unitFields,Object.keys(unitFields)),'UNIT_CREATE',r=>({skuId:key(r,'id')}));
  mutate('PATCH','/skus/:id/units/:unitId',['id','unitId'],body({expectedIdentityVersion:INTEGER,status:STATUS},['expectedIdentityVersion','status']),'UNIT_PATCH',r=>({skuId:key(r,'id'),unitId:key(r,'unitId')}));
  mutate('POST','/skus/:id/units/:unitId/versions',['id','unitId'],body({expectedLatestVersion:INTEGER,...RATE},['expectedLatestVersion',...Object.keys(RATE)]),'VERSION_APPEND',r=>({skuId:key(r,'id'),unitId:key(r,'unitId')}));
  mutate('POST','/projects/:id/sku-links',['id'],body({skuId:UUID,...LINK},['skuId',...Object.keys(LINK)]),'LINK_CREATE',r=>({projectId:key(r,'id')}));
  mutate('PATCH','/projects/:id/sku-links/:skuId',['id','skuId'],body({expectedVersion:INTEGER,...LINK},['expectedVersion'],2),'LINK_PATCH',r=>({projectId:key(r,'id'),skuId:key(r,'skuId')}));
}
