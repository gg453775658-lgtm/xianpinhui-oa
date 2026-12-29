import type {FastifyInstance,FastifyRequest,FastifySchema} from 'fastify';
import {MasterError,isUniqueViolation,executeWarehouseCommand,listOwnedWarehouses,readOwnedWarehouse,listOwnedWarehouseLinks,readOwnedWarehouseLink,listProjectWarehouses,readProjectWarehouse,type WarehouseOperation,type Transaction,type AuthenticatedSubject} from '@xph/db';
import {type FixtureAuthConfig,channelOf,webOrigin,csrf,requireJson,pageLimit} from './auth-routes.js';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const CODE={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'} as const;
const NAME={type:'string',minLength:1,maxLength:120} as const;
const STATUS={type:'string',enum:['ACTIVE','INACTIVE']} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const UNTIL={anyOf:[DATE,{type:'null'}]} as const;
const VERSION={type:'string',maxLength:64,pattern:'^(0|[1-9][0-9]*)$'} as const;
const PAGE={type:'object',additionalProperties:false,properties:{limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:UUID}} as const;
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
const DATES={status:STATUS,validFrom:DATE,validUntilExclusive:UNTIL};
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function params(keys:readonly string[]){return {type:'object',additionalProperties:false,required:keys,properties:Object.fromEntries(keys.map(k=>[k,UUID]))};}
function key(r:Req,k:string):string{const v=r.params[k];if(typeof v!=='string')throw new MasterError(400);return v;}
function listing(r:Req):[number,string]{return [pageLimit(r.query.limit),r.query.after??''];}
function body(properties:Record<string,unknown>,required:readonly string[],minProperties?:number){return {type:'object',properties,required,additionalProperties:false,...(minProperties?{minProperties}:{})};}
const jsonOnly=async(r:FastifyRequest)=>{requireJson(r);};
export function registerFixtureWarehouseRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=config.sessions,base='/api/v1/core/master';
  const read=(path:string,schema:FastifySchema,work:(tx:Transaction,s:AuthenticatedSubject,r:Req)=>Promise<Record<string,unknown>>)=>{
    app.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+path,{schema},async r=>{const a=channelOf(r);return {...await service.withReadSession(a.channel,a.token,(tx,s)=>work(tx,s,r)),requestId:r.id};});
  };
  const mutate=(method:'POST'|'PATCH',path:string,keys:readonly string[],schemaBody:ReturnType<typeof body>,op:WarehouseOperation,target:(r:Req)=>{warehouseId?:string;projectId?:string})=>{
    app.route<{Params:Record<string,string>;Querystring:Record<string,string>}>({method,url:base+path,bodyLimit:8192,onRequest:jsonOnly,schema:{...(keys.length?{params:params(keys)}:{}),querystring:EMPTY,body:schemaBody},handler:async r=>{
      const a=channelOf(r),csrfToken=a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
      const execute=()=>service.withWriteSession(a.channel,a.token,csrfToken,(tx,s)=>executeWarehouseCommand(tx,s,op,target(r),r.body,r.headers['idempotency-key'],r.id));
      try{return {...await execute(),requestId:r.id};}catch(error){if(!isUniqueViolation(error))throw error;try{return {...await execute(),requestId:r.id};}catch(second){if(isUniqueViolation(second))throw new MasterError(409);throw second;}}
    }});
  };
  read('/warehouses',{querystring:PAGE},(tx,s,r)=>listOwnedWarehouses(tx,s,...listing(r)));
  read('/warehouses/:id',{params:params(['id']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedWarehouse(tx,s,key(r,'id'))}));
  read('/projects/:id/warehouse-links',{params:params(['id']),querystring:PAGE},(tx,s,r)=>listOwnedWarehouseLinks(tx,s,key(r,'id'),...listing(r)));
  read('/projects/:id/warehouse-links/:warehouseId',{params:params(['id','warehouseId']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedWarehouseLink(tx,s,key(r,'id'),key(r,'warehouseId'))}));
  read('/projects/:projectId/warehouses',{params:params(['projectId']),querystring:PAGE},(tx,s,r)=>listProjectWarehouses(tx,s,key(r,'projectId'),...listing(r)));
  read('/projects/:projectId/warehouses/:warehouseId',{params:params(['projectId','warehouseId']),querystring:EMPTY},async(tx,s,r)=>({item:await readProjectWarehouse(tx,s,key(r,'projectId'),key(r,'warehouseId'))}));
  mutate('POST','/warehouses',[],body({code:CODE,name:NAME,...DATES},['code','name',...Object.keys(DATES)]),'WAREHOUSE_CREATE',()=>({}));
  mutate('PATCH','/warehouses/:id',['id'],body({expectedVersion:VERSION,name:NAME,...DATES},['expectedVersion'],2),'WAREHOUSE_PATCH',r=>({warehouseId:key(r,'id')}));
  mutate('POST','/projects/:id/warehouse-links',['id'],body({warehouseId:UUID,...DATES},['warehouseId',...Object.keys(DATES)]),'LINK_CREATE',r=>({projectId:key(r,'id')}));
  mutate('PATCH','/projects/:id/warehouse-links/:warehouseId',['id','warehouseId'],body({expectedVersion:VERSION,...DATES},['expectedVersion'],2),'LINK_PATCH',r=>({projectId:key(r,'id'),warehouseId:key(r,'warehouseId')}));
}
