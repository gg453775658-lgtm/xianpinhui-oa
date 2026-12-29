import type { FastifyInstance,FastifyRequest,FastifySchema } from 'fastify';
import { MasterError,isUniqueViolation,executePartyCommand,listOwnedParties,readOwnedParty,listOwnedProjectSuppliers,readOwnedProjectSupplier,listOwnedManufacturerLinks,readOwnedManufacturerLink,listProjectSuppliers,readProjectSupplier,listScopedManufacturers,readScopedManufacturer,type PartyOperation,type Transaction,type AuthenticatedSubject } from '@xph/db';
import { type FixtureAuthConfig,channelOf,webOrigin,csrf,requireJson,pageLimit } from './auth-routes.js';

const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const CODE={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'} as const;
const NAME={type:'string',minLength:1,maxLength:120} as const;
const STATUS={type:'string',enum:['ACTIVE','INACTIVE']} as const;
const DATE={type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'} as const;
const UNTIL={anyOf:[DATE,{type:'null'}]} as const;
const VERSION={type:'string',maxLength:64,pattern:'^(0|[1-9][0-9]*)$'} as const;
const PAGE={type:'object',additionalProperties:false,properties:{limit:{type:'string',pattern:'^[1-9][0-9]{0,2}$'},after:UUID}} as const;
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
const LINK={status:STATUS,validFrom:DATE,validUntilExclusive:UNTIL};
type Req=FastifyRequest<{Params:Record<string,string>;Querystring:Record<string,string>}>;
function params(keys:readonly string[]){return {type:'object',additionalProperties:false,required:keys,properties:Object.fromEntries(keys.map(k=>[k,UUID]))};}
function id(r:Req,k:string):string{const v=r.params[k];if(typeof v!=='string')throw new MasterError(400);return v;}
function listing(r:Req):[number,string]{return [pageLimit(r.query.limit),r.query.after??''];}
function body(properties:Record<string,unknown>,required:readonly string[],minProperties?:number){return {type:'object',properties,required,additionalProperties:false,...(minProperties?{minProperties}:{})};}
const jsonOnly=async(request:FastifyRequest)=>{requireJson(request);};

export function registerFixturePartyRoutes(app:FastifyInstance,config:FixtureAuthConfig):void{
  const service=config.sessions,base='/api/v1/core/master';
  const read=(path:string,schema:FastifySchema,work:(tx:Transaction,s:AuthenticatedSubject,r:Req)=>Promise<Record<string,unknown>>)=>{
    app.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(base+path,{schema},async r=>{
      const a=channelOf(r);return {...await service.withReadSession(a.channel,a.token,(tx,s)=>work(tx,s,r)),requestId:r.id};
    });
  };
  const mutate=(method:'POST'|'PATCH',path:string,keys:readonly string[],schemaBody:ReturnType<typeof body>,op:PartyOperation,target:(r:Req)=>{supplierId?:string;manufacturerId?:string;projectId?:string})=>{
    app.route<{Params:Record<string,string>;Querystring:Record<string,string>}>({method,url:base+path,bodyLimit:8192,onRequest:jsonOnly,schema:{...(keys.length?{params:params(keys)}:{}),querystring:EMPTY,body:schemaBody},handler:async r=>{
      const a=channelOf(r),csrfToken=a.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
      const execute=()=>service.withWriteSession(a.channel,a.token,csrfToken,(tx,s)=>executePartyCommand(tx,s,op,target(r),r.body,r.headers['idempotency-key'],r.id));
      try{return {...await execute(),requestId:r.id};}catch(error){if(!isUniqueViolation(error))throw error;try{return {...await execute(),requestId:r.id};}catch(second){if(isUniqueViolation(second))throw new MasterError(409);throw second;}}
    }});
  };
  read('/suppliers',{querystring:PAGE},(tx,s,r)=>listOwnedParties(tx,s,'supplier',...listing(r)));
  read('/suppliers/:id',{params:params(['id']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedParty(tx,s,'supplier',id(r,'id'))}));
  read('/manufacturers',{querystring:PAGE},(tx,s,r)=>listOwnedParties(tx,s,'manufacturer',...listing(r)));
  read('/manufacturers/:id',{params:params(['id']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedParty(tx,s,'manufacturer',id(r,'id'))}));
  read('/suppliers/:id/manufacturer-links',{params:params(['id']),querystring:PAGE},(tx,s,r)=>listOwnedManufacturerLinks(tx,s,id(r,'id'),...listing(r)));
  read('/suppliers/:id/manufacturer-links/:manufacturerId',{params:params(['id','manufacturerId']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedManufacturerLink(tx,s,id(r,'id'),id(r,'manufacturerId'))}));
  read('/projects/:id/supplier-links',{params:params(['id']),querystring:PAGE},(tx,s,r)=>listOwnedProjectSuppliers(tx,s,id(r,'id'),...listing(r)));
  read('/projects/:id/supplier-links/:supplierId',{params:params(['id','supplierId']),querystring:EMPTY},async(tx,s,r)=>({item:await readOwnedProjectSupplier(tx,s,id(r,'id'),id(r,'supplierId'))}));
  read('/projects/:projectId/suppliers',{params:params(['projectId']),querystring:PAGE},(tx,s,r)=>listProjectSuppliers(tx,s,id(r,'projectId'),...listing(r)));
  read('/projects/:projectId/suppliers/:supplierId',{params:params(['projectId','supplierId']),querystring:EMPTY},async(tx,s,r)=>({item:await readProjectSupplier(tx,s,id(r,'projectId'),id(r,'supplierId'))}));
  read('/projects/:projectId/suppliers/:supplierId/manufacturers',{params:params(['projectId','supplierId']),querystring:PAGE},(tx,s,r)=>listScopedManufacturers(tx,s,id(r,'projectId'),id(r,'supplierId'),...listing(r)));
  read('/projects/:projectId/suppliers/:supplierId/manufacturers/:manufacturerId',{params:params(['projectId','supplierId','manufacturerId']),querystring:EMPTY},async(tx,s,r)=>({item:await readScopedManufacturer(tx,s,id(r,'projectId'),id(r,'supplierId'),id(r,'manufacturerId'))}));
  const partyCreate=body({code:CODE,name:NAME,status:STATUS},['code','name','status']),partyPatch=body({expectedVersion:VERSION,name:NAME,status:STATUS},['expectedVersion'],2);
  mutate('POST','/suppliers',[],partyCreate,'SUPPLIER_CREATE',()=>({}));
  mutate('PATCH','/suppliers/:id',['id'],partyPatch,'SUPPLIER_PATCH',r=>({supplierId:id(r,'id')}));
  mutate('POST','/manufacturers',[],partyCreate,'MANUFACTURER_CREATE',()=>({}));
  mutate('PATCH','/manufacturers/:id',['id'],partyPatch,'MANUFACTURER_PATCH',r=>({manufacturerId:id(r,'id')}));
  const relationPatch=body({expectedVersion:VERSION,...LINK},['expectedVersion'],2);
  mutate('POST','/suppliers/:id/manufacturer-links',['id'],body({manufacturerId:UUID,...LINK},['manufacturerId',...Object.keys(LINK)]),'CHANNEL_LINK_CREATE',r=>({supplierId:id(r,'id')}));
  mutate('PATCH','/suppliers/:id/manufacturer-links/:manufacturerId',['id','manufacturerId'],relationPatch,'CHANNEL_LINK_PATCH',r=>({supplierId:id(r,'id'),manufacturerId:id(r,'manufacturerId')}));
  mutate('POST','/projects/:id/supplier-links',['id'],body({supplierId:UUID,...LINK},['supplierId',...Object.keys(LINK)]),'PROJECT_LINK_CREATE',r=>({projectId:id(r,'id')}));
  mutate('PATCH','/projects/:id/supplier-links/:supplierId',['id','supplierId'],relationPatch,'PROJECT_LINK_PATCH',r=>({projectId:id(r,'id'),supplierId:id(r,'supplierId')}));
}
