import type {FastifyInstance,FastifyRequest} from 'fastify';
import {EvidenceAttachments,EVIDENCE_LIMIT,EVIDENCE_MIMES,EvidenceError,AuthorizationDenied,isEvidenceMime,type EvidenceFixtureStore,type EvidenceSession} from '@xph/db';
import {channelOf,webOrigin,csrf,type FixtureAuthConfig} from './auth-routes.js';
const UUID={type:'string',minLength:36,maxLength:36,pattern:'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'} as const;
const EMPTY={type:'object',additionalProperties:false,properties:{}} as const;
function params(detail:boolean){
  return {type:'object',additionalProperties:false,required:detail?['projectId','attachmentId']:['projectId'],properties:detail?{projectId:UUID,attachmentId:UUID}:{projectId:UUID}};
}
function session(r:FastifyRequest,config:FixtureAuthConfig,write:boolean):EvidenceSession{
  const auth=channelOf(r);
  const csrfToken=write&&auth.channel==='WEB'?(webOrigin(r,config.webOrigin),csrf(r)):r.headers['x-csrf-token'];
  if(auth.channel==='MINI'&&csrfToken!==undefined)throw new AuthorizationDenied();
  return {...auth,csrfToken};
}
function media(r:FastifyRequest){
  const value=r.headers['content-type'];
  if(!isEvidenceMime(value)||r.headers['content-encoding']!==undefined||r.headers['content-disposition']!==undefined)throw new EvidenceError(415);
  const length=r.headers['content-length'];
  if(length!==undefined){
    if(typeof length!=='string'||!(/^(0|[1-9][0-9]{0,15})$/).test(length))throw new EvidenceError(400);
    if(BigInt(length)>BigInt(EVIDENCE_LIMIT))throw new EvidenceError(413);
    if(length==='0')throw new EvidenceError(400);
  }
  if(r.headers['transfer-encoding']!==undefined&&r.headers['transfer-encoding']!=='chunked')throw new EvidenceError(400);
  return value;
}
export function registerFixtureEvidenceRoutes(app:FastifyInstance,config:FixtureAuthConfig,store:EvidenceFixtureStore):void {
  // Fail during construction on wrong/fake stores, not after receiving file bytes.
  const service=new EvidenceAttachments(config.sessions,store);
  app.register(async scope=>{
    scope.setErrorHandler((error,request,reply)=>{
      if(error instanceof EvidenceError&&error.statusCode===503)return reply.code(503).send({code:'EVIDENCE_UNAVAILABLE',message:'Evidence unavailable',requestId:request.id});
      throw error; // preserve application error handler and response semantics otherwise
    });
    // Encapsulated parsers; no change to application JSON/default bodyLimit.
    for(const mime of EVIDENCE_MIMES)scope.addContentTypeParser(mime,{parseAs:'buffer',bodyLimit:EVIDENCE_LIMIT},(_r,body,done)=>done(null,body));
    const reservations=new WeakMap<FastifyRequest,()=>void>();
    const release=(r:FastifyRequest)=>{reservations.get(r)?.();reservations.delete(r);};
    scope.addHook('onResponse',async r=>{release(r);});
    scope.addHook('onError',async r=>{release(r);});
    scope.addHook('onRequestAbort',async r=>{release(r);});
    const prefix='/api/v1/core/projects/:projectId/evidence-attachments';
    scope.post<{Params:{projectId:string};Querystring:Record<string,unknown>;Body:Buffer}>(prefix,{
      bodyLimit:EVIDENCE_LIMIT,
      schema:{params:params(false),querystring:EMPTY},
      onRequest:async r=>{
        // onRequest precedes body parsing and any file writes; schema validation runs later.
        if(Object.keys(r.query??{}).length)throw new EvidenceError(400);
        const auth=session(r,config,true);media(r);
        await service.preflight(auth,r.params.projectId,r.headers['idempotency-key']);
        if(r.raw.destroyed||r.raw.aborted)throw new EvidenceError(400);
        reservations.set(r,store.beginUploadRequest());
      },
    },async r=>{
      const auth=session(r,config,true),mime=media(r);
      return {...await service.upload(auth,r.params.projectId,r.body,mime,r.headers['idempotency-key'],r.id),requestId:r.id};
    });
    scope.get<{Params:{projectId:string;attachmentId:string}}>(prefix+'/:attachmentId',{exposeHeadRoute:false,schema:{params:params(true),querystring:EMPTY}},async r=>({...await service.metadata(session(r,config,false),r.params.projectId,r.params.attachmentId),requestId:r.id}));
    scope.get<{Params:{projectId:string;attachmentId:string}}>(prefix+'/:attachmentId/download',{exposeHeadRoute:false,schema:{params:params(true),querystring:EMPTY}},async(r,reply)=>{
      const result=await service.download(session(r,config,false),r.params.projectId,r.params.attachmentId,r.id);
      return reply.header('x-content-type-options','nosniff').header('content-disposition','attachment; filename="evidence-'+result.id+'.bin"').type('application/octet-stream').send(result.bytes);
    });
  });
}
