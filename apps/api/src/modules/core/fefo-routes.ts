import type {FastifyInstance,FastifySchema} from 'fastify';
import {FefoCandidates,EvidenceError,D2Error,type D2Session,type EvidenceFixtureStore} from '@xph/db';
import {type FixtureAuthConfig} from './auth-routes.js';
import {D2_UUID,D2_EMPTY,d2schemaObj,d2param,d2session,type D2Req} from './compliance-rule-routes.js';
const quantity={type:'string',minLength:1,maxLength:19,pattern:'^(0|[1-9][0-9]{0,18})$'};
const params=(key:'id'|'skuId')=>d2schemaObj({projectId:D2_UUID,warehouseId:D2_UUID,[key]:D2_UUID},['projectId','warehouseId',key]);
export function registerFixtureFefoRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore){
  const service=new FefoCandidates(config.sessions,store),prefix='/api/v1/core/projects/:projectId/warehouses/:warehouseId';
  app.register(async scoped=>{
    const read=(path:string,schema:FastifySchema,work:(r:D2Req,a:D2Session,p:string,w:string)=>Promise<Readonly<Record<string,unknown>>>)=>{
      scoped.get<{Params:Record<string,string>;Querystring:Record<string,string>}>(prefix+path,{exposeHeadRoute:false,schema},async(r,reply)=>{
        try{return {...await work(r,d2session(r,config,false),d2param(r,'projectId'),d2param(r,'warehouseId')),requestId:r.id};}
        catch(e){if((e instanceof D2Error||e instanceof EvidenceError)&&e.statusCode===503)return reply.code(503).send({code:'INVENTORY_VERIFICATION_UNAVAILABLE',message:'Inventory verification unavailable',requestId:r.id});throw e;}
      });
    };
    read('/inventory-layers/:id/eligibility',{params:params('id'),querystring:D2_EMPTY},(r,a,p,w)=>service.eligibility(a,p,w,d2param(r,'id')));
    read('/fefo-candidates/:skuId',{params:params('skuId'),querystring:d2schemaObj({qtyE3:quantity},['qtyE3'])},(r,a,p,w)=>service.candidates(a,p,w,d2param(r,'skuId'),r.query.qtyE3));
  });
}
