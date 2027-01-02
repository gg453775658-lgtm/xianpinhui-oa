import type {FastifyInstance} from 'fastify';
import {DemandBoardCandidate} from '@xph/db/testing';
import {D2Error,type EvidenceFixtureStore} from '@xph/db';
import {D2_UUID,d2schemaObj,d2session,d2param,type D2Req} from '../core/compliance-rule-routes.js';
import type {FixtureAuthConfig} from '../core/auth-routes.js';

// Explicit isolated fixture registration only. Never add this to buildApp or the
// existing runtime feature configuration; delivery.demand remains NOT_IMPLEMENTED.
export function registerDemandBoardCandidate(app:FastifyInstance,auth:FixtureAuthConfig,store:EvidenceFixtureStore){
 if(process.env.NODE_ENV?.toLowerCase()==='production'||auth.confirm!=='ISOLATED_TEST_ONLY')throw Error('Demand board is fixture-only');
 const service=new DemandBoardCandidate(auth.sessions,store);
 app.get<{Params:Record<string,string>;Querystring:Record<string,string>}>('/api/v1/delivery/projects/:projectId/warehouses/:warehouseId/demand-board',{
  exposeHeadRoute:false,schema:{params:d2schemaObj({projectId:D2_UUID,warehouseId:D2_UUID},['projectId','warehouseId']),
   querystring:d2schemaObj({skuId:D2_UUID,throughDay:{type:'string',minLength:10,maxLength:10,pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}},['skuId','throughDay'])}
 },async(r:D2Req,reply)=>{
  try{return {...await service.read(d2session(r,auth,false),d2param(r,'projectId'),d2param(r,'warehouseId'),String(r.query.skuId),String(r.query.throughDay)),requestId:r.id};}
  catch(e){if(e instanceof D2Error&&e.statusCode===503)return reply.code(503).send({code:'DEMAND_VERIFICATION_UNAVAILABLE',message:'Demand verification unavailable',requestId:r.id});throw e;}
 });
}
