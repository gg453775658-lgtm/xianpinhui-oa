import {isDraftId} from '@xph/domain';
import {AuthSessions} from '../../session.js';
import {AuthorizationDenied} from '../../authorization.js';
import {fieldBigInt} from '../../connection.js';
import {sql} from '../../sql.js';
import {DraftAccessError,requireDraftCapability} from './capability.js';
import type {IntakeSession} from './capability.js';
export class DraftFrontContract{
 constructor(private readonly sessions:AuthSessions){if(!(sessions instanceof AuthSessions))throw new Error('Authenticated sessions required');}
 async capabilities(a:IntakeSession,project:string,warehouse:string){
  if(!isDraftId(project)||!isDraftId(warehouse))throw new DraftAccessError(400);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   const ok=async(key:import('./capability.js').DraftFeature,role:'OWNER'|'SALESPERSON',wh:string|null)=>{try{await requireDraftCapability(tx,s,key,role,project,wh);return true;}catch(e){if(e instanceof DraftAccessError&&e.statusCode===404||e instanceof AuthorizationDenied)return false;throw e;}};
   const mediaEra=(await tx.query(sql`SELECT 1 AS installed FROM _prisma_migrations WHERE migration_name='20261230002800_intake_source_and_confirmed_drafts' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`)).length===1;
   return {managePrices:await ok('delivery.prices','OWNER',null),proxyDraft:await ok('delivery.orders','SALESPERSON',warehouse),
    manageAliases:await ok('smart.aiIntake','OWNER',null),textDraft:await ok('smart.aiIntake','SALESPERSON',warehouse),...(mediaEra?{fileImport:await ok('delivery.fileImport','SALESPERSON',warehouse)}:{}),imageIntake:mediaEra&&await ok('smart.imageIntake','SALESPERSON',warehouse),cloudIntake:false};
  });
 }
 async inbox(a:IntakeSession,project:string,kind:'PRICE'|'END'|'ALIAS',after:string,limit:number){
  if(!isDraftId(project)||after!==''&&!isDraftId(after)||!Number.isInteger(limit)||limit<1||limit>100||!['PRICE','END','ALIAS'].includes(kind))throw new DraftAccessError(400);
  return this.sessions.withReadSession(a.channel,a.token,async(tx,s)=>{
   await requireDraftCapability(tx,s,kind==='ALIAS'?'smart.aiIntake':'delivery.prices','OWNER',project,null);
   const rows=kind==='PRICE'?await tx.query(sql`SELECT t.request_id AS cursor,t.rule_id AS object_id,t.version,t.maker_id,t.sku_id,t.tier,t.customer_id,t.grade_id,t.base_unit_id,t.base_unit_version,t.valid_from,t.valid_until_exclusive,t.basis,t.base_price_e4,t.numerator,t.denominator,t.tax_rate_bps FROM delivery_price_terms t
    WHERE t.org_id=${s.orgId} AND t.project_id=${project} AND t.request_id>${after} AND NOT EXISTS(SELECT 1 FROM delivery_price_decision d WHERE d.org_id=t.org_id AND d.project_id=t.project_id AND d.rule_id=t.rule_id AND d.version=t.version) ORDER BY t.request_id LIMIT ${limit+1}`):
    kind==='END'?await tx.query(sql`SELECT e.id AS cursor,e.id AS object_id,e.rule_version AS version,e.maker_id,e.rule_id,e.until_exclusive FROM delivery_price_end_request e
     WHERE e.org_id=${s.orgId} AND e.project_id=${project} AND e.id>${after} AND NOT EXISTS(SELECT 1 FROM delivery_price_end_decision d WHERE d.org_id=e.org_id AND d.project_id=e.project_id AND d.request_id=e.id) ORDER BY e.id LIMIT ${limit+1}`):
    await tx.query(sql`SELECT e.id AS cursor,e.id AS object_id,e.expected_version AS version,e.maker_id,e.kind,e.customer_id,e.normalized_label,e.sku_id,e.unit_id,e.unit_version,e.unit_label,e.target_status FROM smart_alias_request e
     WHERE e.org_id=${s.orgId} AND e.project_id=${project} AND e.id>${after} AND NOT EXISTS(SELECT 1 FROM smart_alias_decision d WHERE d.org_id=e.org_id AND d.project_id=e.project_id AND d.request_id=e.id) ORDER BY e.id LIMIT ${limit+1}`);
   const items=rows.slice(0,limit).map(r=>{
    const data:Record<string,string|null>={};for(const [k,v] of Object.entries(r))if(!['cursor','object_id','maker_id','version'].includes(k)){data[k]=v===null?null:String(v);}
    return {objectId:r.object_id,version:fieldBigInt(r.version).toString(),mayReview:r.maker_id!==s.userId,details:data};
   });
   return {kind,items,next:rows.length>limit?rows[limit-1]?.cursor??null:null};
  });
 }
}
