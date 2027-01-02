import {afterGradeAction,roles26,roles27,roles29} from './reservation-permissions.mjs';
import rolesAt23 from './schema-23-role-catalog.json' with {type:'json'};
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ACTION_CODES,ROLE_CODES,definition,authorize,narrowAccess,projectAuthorizedRecord,AuthorizationDenied,sql,fieldBigInt,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {FEATURE_PLANNING_CATALOG,FEATURE_CONFIGURATION_ROLE_ORDER,normalizeFeatureRoles,normalizeFeatureConfiguration,validateBalancedJournal} from '../../packages/domain/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),ROOT='/api/v1/core/features';
const key='delivery.prices',key2='smart.aiIntake',req=k=>ROOT+'/'+k+'/requests',path=(k,id)=>req(k)+'/'+id;
const config=(v,roles=[],state='DISABLED')=>({expectedVersion:String(v),state,allowedRoles:roles});
const approval=v=>({expectedVersion:String(v)});
const refusal=(v,reason='STALE_VERSION')=>({expectedVersion:String(v),reason});
const TABLES=['feature_flag','feature_flag_request','feature_flag_request_role','feature_flag_decision','feature_flag_revision','feature_config_event','feature_config_command'];
const staticSql=(q)=>({sqlite:q,postgres:q,values:[]});
const counts=async db=>Promise.all(TABLES.map(async name=>fieldBigInt((await db.read(staticSql('SELECT COUNT(*) AS n FROM '+name)))[0].n)));
function assertEvent(response,operation,expected,result,replayed=false){
  const r=H.ok(response);assert.equal(r.event,operation);assert.equal(r.expectedVersion,String(expected));assert.equal(r.resultVersion,result===null?null:String(result));
  assert.equal(r.status,operation==='REQUESTED'?'PENDING_REVIEW':operation);assert.equal(r.replayed,replayed);assert.match(r.auditEventId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(Object.keys(r).sort(),['id','key','event','status','expectedVersion','resultVersion','auditEventId','replayed','requestId'].sort());return r;
}
const showRoles=(r,cfgVersion,roles,explicit=true)=>{
  const x=H.ok(r);assert.equal(x.registryStatus,'NOT_IMPLEMENTED');assert.equal(x.state,'DISABLED');assert.equal(x.configVersion,String(cfgVersion));assert.equal(x.canEnable,false);
  assert.equal(x.explicitConfiguration,explicit);assert.deepEqual(x.allowedRoles,roles);assert.equal(x.newEntryCandidate,false);assert.equal(x.actualAccess,'NOT_EVALUATED');return x;
};
async function loginRoles(ep,p,tokens,roles){for(const r of roles)for(const ch of ['WEB','MINI'])tokens[r+':'+ch]=await H.login(ep,p,r,ch);}
function httpClients(ep,tokens){
  const headers=(r,ch,write=false,target=ep)=>H.auth(tokens[r+':'+ch],ch,target,write);
  return {get:(r,url,ch='WEB',target=ep)=>H.http(target,'GET',url,headers(r,ch,false,target)),
    post:(r,url,body,idem=u(),ch='WEB',target=ep,extra={})=>H.http(target,'POST',url,{...headers(r,ch,true,target),'idempotency-key':idem,...extra},body),headers};
}
export async function runFeatureSuite(t,fixture){
  const {db,evidenceStore}=fixture,p=H.plan(),tokens={},rate=randomBytes(32);let clock=Date.now();
  const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  let one,two,first,firstKey,firstApproval,left,right,chosen,loser,chosenApproval,staleOwner,staleReq;
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();}finally{await fixture.close();}});
  let C;
  await t.test('[示例] exact fresh 12 history, fixed catalogue and original actions, no configuration/user seed; pure public exports',async()=>{
    const h=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(h.length,23);assert.equal(h[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(h[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(h[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(h[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(h[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(h[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(h[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(h[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(h[14].migration_name,'20261230001500_core_customer_grade');assert.equal(h[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(h[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(h[11].migration_name,'20261230001200_core_receipt_arrival');assert.equal(h[9].migration_name,'20261230001000_core_purchase_order');assert.equal(h[10].migration_name,'20261230001100_core_feature_configuration');
    assert.deepEqual(await counts(db),Array(7).fill(0n));
    assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM app_user`))[0].n),0n);
    assert.deepEqual((await db.read(sql`SELECT key,zone,status,prerequisites_json FROM feature_catalog ORDER BY key`)).map(x=>({...x})),
      FEATURE_PLANNING_CATALOG.map(x=>({key:x.key,zone:x.zone,status:x.status,prerequisites_json:x.prerequisites===null?null:JSON.stringify(x.prerequisites)})).sort((a,b)=>a.key<b.key?-1:1));
    assert.equal(FEATURE_PLANNING_CATALOG.filter(x=>x.status==='CORE_UNCONFIGURABLE').length,9);
    assert.equal(FEATURE_PLANNING_CATALOG.filter(x=>x.status==='NOT_IMPLEMENTED').length,27);
    // This fixture is intentionally pinned through schema 023, not the live application version.
    // Frozen reviewed dictionary: e27e543, role-catalog.ts blob 1c1f8ef98e373a356edab76ebdfaed56955037a9.
    // Schema 024/025 add no action/role seeds. Later exact deltas are independently listed in reservation-permissions.
    const codesAt23=Object.keys(rolesAt23).sort(),pairsOf=byCode=>Object.entries(byCode).flatMap(([code,roles])=>roles.map(role=>role+':'+code)).sort();
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(x=>x.code),codesAt23);
    const pairs=(await db.read(sql`SELECT role_code,permission_code FROM role_permission`)).map(x=>x.role_code+':'+x.permission_code).sort();
    assert.deepEqual(pairs,pairsOf(rolesAt23));
    // Keep checking current code metadata too: exact keys and all role assignments, no prefix exclusions.
    const post23={...roles26,...roles27,...roles29};
    assert.deepEqual([...ACTION_CODES].sort(),[...codesAt23,...Object.keys(post23)].sort());
    assert.deepEqual(ACTION_CODES.flatMap(a=>definition(a).roles.map(role=>role+':'+a)).sort(),[...pairs,...pairsOf(post23)].sort());
    assert.deepEqual(pairs.filter(x=>x.includes(':feature.config.')),['OWNER:feature.config.read','OWNER:feature.config.request','OWNER:feature.config.review']);
    assert.deepEqual(FEATURE_CONFIGURATION_ROLE_ORDER,ROLE_CODES);assert.equal(normalizeFeatureRoles(['FINANCE','OWNER','OWNER']),null);
    assert.deepEqual(normalizeFeatureRoles([]),[]);assert.deepEqual(normalizeFeatureRoles(['WAREHOUSE','OWNER']),['OWNER','WAREHOUSE']);
    const hidden=[];Object.defineProperty(hidden,'0',{get(){throw new Error('must not invoke accessor');}});assert.equal(normalizeFeatureRoles(hidden),null);
    assert.equal(normalizeFeatureConfiguration(key,config(0,[])).ok,true);assert.equal(normalizeFeatureConfiguration(key,config('9223372036854775808',[])).ok,false);
    assert.equal(normalizeFeatureConfiguration(key,{...config(0),implemented:true}).ok,false);
    assert.equal(validateBalancedJournal([{accountCode:'D',debitCents:'1',creditCents:'0'},{accountCode:'C',debitCents:'0',creditCents:'1'}]).totalCents,1n);
    const plain=buildApp();try{assert.equal((await plain.inject({method:'GET',url:ROOT+'/me'})).statusCode,404);}finally{await plain.close();}
    // Reapply exactly this real historical migration prefix; the current 024/025 capability has its own genuine suites.
    await fixture.migrate({throughInvoiceMatching:true});assert.deepEqual(await counts(db),Array(7).fill(0n));
    await H.seed(db,p);await H.credentials(db,p,[...ROLE_CODES,'DUAL','FOREIGN_OWNER','NOROLE']);
    one=await H.endpoint(svc,evidenceStore);two=await H.endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock),evidenceStore);
    await loginRoles(one,p,tokens,[...ROLE_CODES,'DUAL','FOREIGN_OWNER','NOROLE']);C=httpClients(one,tokens);
  });
  await t.test('[示例] six-role real loopback Web/Mini, private OWNER views, all 27 enable/drain denied, every core key invariant',async()=>{
    for(const r of [...ROLE_CODES,'NOROLE'])for(const ch of ['WEB','MINI']){
      const me=H.ok(await C.get(r,ROOT+'/me',ch));assert.equal(me.items.length,36);
      for(const x of me.items){assert.equal(x.newEntryCandidate,false);assert.equal(x.actualAccess,'NOT_EVALUATED');assert.equal(x.completion,'NOT_EVALUATED_NO_AUTHORIZED_OBJECT');
        assert(!Object.hasOwn(x,'allowedRoles'));assert(!Object.hasOwn(x,'makerId'));assert(!Object.hasOwn(x,'configVersion'));}
      if(r==='OWNER'){assert.equal(H.ok(await C.get(r,ROOT,ch)).total,'36');showRoles(await C.get(r,ROOT+'/'+key,ch),0,[],false);}
      else{await H.expect(C.get(r,ROOT,ch),404);await H.expect(C.get(r,req(key),ch),404);await H.expect(C.post(r,req(key),config(0),u(),ch),404);}
    }
    await H.expect(H.http(one,'GET',ROOT+'/me'),401);
    for(const entry of FEATURE_PLANNING_CATALOG){
      if(entry.status==='CORE_UNCONFIGURABLE'){const x=H.ok(await C.get('OWNER',ROOT+'/'+entry.key));assert.equal(x.coreNotControlled,true);assert.equal(x.configurable,false);assert.equal(x.state,null);await H.expect(C.post('OWNER',req(entry.key),config(0),u(),'MINI'),422);}
      else for(const state of ['ENABLED','DRAINING'])await H.expect(C.post('OWNER',req(entry.key),config(0,['OWNER'],state),u(),'MINI'),422);
    }
    await H.expect(C.get('OWNER',ROOT+'/delivery.unknown'),404);await H.expect(C.post('OWNER',req('delivery.unknown'),config(0)),404);
    await H.expect(C.post('OWNER',req(key),{...config(0),actorId:p.user.DUAL}),400);
    await H.expect(C.post('OWNER',req(key),{...config(0),implemented:true}),400);
    await H.expect(C.post('OWNER',req(key),config(0,['OWNER','OWNER'])),400);
    await H.expect(C.post('OWNER',req(key),config('9223372036854775808')),422);
    await H.expect(C.post('OWNER',req(key),config(0),u(),'WEB',one,{origin:'http://invalid.local'}),403);
    await H.expect(C.post('OWNER',req(key),config(0),u(),'WEB',one,{'x-csrf-token':''}),403);
    await H.expect(C.post('OWNER',req(key),config(0),u(),'MINI',one,{'x-csrf-token':'invalid'}),403);
    assert.deepEqual(await counts(db),Array(7).fill(0n));
  });
  await t.test('[示例] explicit empty disabled preconfiguration, independent review and immutable original response',async()=>{
    firstKey=u();first=assertEvent(await C.post('OWNER',req(key),config(0),firstKey,'MINI'),'REQUESTED',0,null);
    const same=assertEvent(await C.post('OWNER',req(key),config(0),firstKey,'WEB'),'REQUESTED',0,null,true);assert.equal(same.id,first.id);assert.equal(same.auditEventId,first.auditEventId);
    await H.expect(C.post('OWNER',req(key),config(0,['OWNER']),firstKey),409);
    await H.expect(C.post('OWNER',req(key2),config(0),firstKey),409);
    showRoles(await C.get('OWNER',ROOT+'/'+key),0,[],false);
    assert.deepEqual(await counts(db),[0n,1n,0n,0n,0n,1n,1n]);
    await H.expect(C.post('OWNER',path(key,first.id)+'/approve',approval(0)),404);
    await H.expect(C.post('DUAL',path(key,first.id)+'/approve',approval(1)),409);
    await H.expect(C.post('DUAL',path(key,first.id)+'/reject',refusal(1)),409);
    await H.expect(C.post('OWNER',path(key,first.id)+'/reject',refusal(0)),404);
    await H.expect(C.post('FOREIGN_OWNER',path(key,first.id)+'/approve',approval(0)),404);
    await H.expect(C.get('FOREIGN_OWNER',path(key,first.id)),404);
    await H.expect(C.get('DUAL',path(key2,first.id)),404);
    firstApproval=u();const approve=assertEvent(await C.post('DUAL',path(key,first.id)+'/approve',approval(0),firstApproval,'WEB'),'APPROVED',0,1);
    assert.equal(approve.id,first.id);showRoles(await C.get('OWNER',ROOT+'/'+key),1,[]);
    assert.deepEqual(await counts(db),[1n,1n,0n,1n,1n,2n,2n]);
    const d=H.ok(await C.get('OWNER',path(key,first.id)));assert.equal(d.status,'APPROVED');assert.equal(d.reviewerId,p.user.DUAL);assert.equal(d.makerId,p.user.OWNER);assert.equal(d.resultVersion,'1');assert.deepEqual(d.allowedRoles,[]);
    await H.expect(C.post('OWNER',req(key),config(1)),422);
    await H.expect(C.post('DUAL',path(key,first.id)+'/approve',approval(0)),409);
    await H.expect(C.post('DUAL',path(key,first.id)+'/reject',refusal(0)),409);
    const replay=assertEvent(await C.post('DUAL',path(key,first.id)+'/approve',approval(0),firstApproval,'MINI'),'APPROVED',0,1,true);
    assert.equal(replay.auditEventId,approve.auditEventId);
  });
  await t.test('[示例] canonical payload and actual two-handle CAS for distinct competing approvals and stale request rejection',async()=>{
    const id=u();left=assertEvent(await C.post('OWNER',req(key),config(1,['WAREHOUSE','FINANCE']),id),'REQUESTED',1,null);
    const dup=assertEvent(await C.post('OWNER',req(key),config(1,['FINANCE','WAREHOUSE']),id,'MINI',two),'REQUESTED',1,null,true);
    assert.equal(dup.id,left.id);
    right=assertEvent(await C.post('OWNER',req(key),config(1,['SALESPERSON']),u(),'MINI',two),'REQUESTED',1,null);
    assert.notEqual(left.id,right.id);
    const keys=[u(),u()];
    const results=await Promise.all([C.post('DUAL',path(key,left.id)+'/approve',approval(1),keys[0],'WEB',one),C.post('DUAL',path(key,right.id)+'/approve',approval(1),keys[1],'MINI',two)]);
    assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
    const win=results[0].status===200?0:1;chosen=win===0?left:right;loser=win===0?right:left;chosenApproval=keys[win];
    assertEvent(results[win],'APPROVED',1,2);const expected=win===0?['FINANCE','WAREHOUSE']:['SALESPERSON'];showRoles(await C.get('OWNER',ROOT+'/'+key),2,expected);
    assertEvent(await C.post('DUAL',path(key,loser.id)+'/reject',refusal(1),u(),'MINI'),'REJECTED',1,null);
    assert.equal(H.ok(await C.get('OWNER',path(key,loser.id))).status,'REJECTED');
    const page=H.ok(await C.get('OWNER',req(key)+'?limit=1'));assert.equal(page.total,'3');assert.equal(page.items.length,1);
    const next=H.ok(await C.get('OWNER',req(key)+'?limit=200&after='+page.items[0].id,'MINI'));assert.equal(next.total,'3');assert.equal(next.items.length,2);assert(next.items.every(x=>x.id>page.items[0].id));
    assert.equal(H.ok(await C.get('FOREIGN_OWNER',req(key))).total,'0');
    assertEvent(await C.post('DUAL',path(key,chosen.id)+'/approve',approval(1),chosenApproval,'MINI'),'APPROVED',1,2,true);
    assertEvent(await C.post('DUAL',path(key,first.id)+'/approve',approval(0),firstApproval,'MINI'),'APPROVED',0,1,true);
    assertEvent(await C.post('OWNER',req(key),config(0),firstKey,'MINI'),'REQUESTED',0,null,true);
    const me=H.ok(await C.get('FINANCE',ROOT+'/me')).items.find(x=>x.key===key);assert.equal(me.state,'DISABLED');assert.equal(me.impact,'NOT_EVALUATED_NO_AUTHORIZED_OBJECT');assert(!Object.hasOwn(me,'allowedRoles'));
  });
  await t.test('[示例] same-key real race, expired maker/independent reviewer, history not rewritten',async()=>{
    const idem=u();const results=await Promise.all([C.post('DUAL',req(key2),config(0,['WAREHOUSE']),idem,'WEB',one),C.post('DUAL',req(key2),config(0,['WAREHOUSE']),idem,'MINI',two)]);
    const values=results.map(H.ok);assert.equal(values[0].id,values[1].id);assert.equal(values[0].auditEventId,values[1].auditEventId);assert.deepEqual(values.map(x=>x.replayed).sort(),[false,true]);staleReq=values[0].id;
    await H.expect(C.post('DUAL',path(key2,staleReq)+'/approve',approval(0)),404);
    staleOwner=tokens['DUAL:WEB'];
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.DUAL}`));
    await H.expect(C.get('DUAL',ROOT),401);
    await H.expect(C.post('OWNER',path(key2,staleReq)+'/approve',approval(0)),422);
    assertEvent(await C.post('OWNER',path(key2,staleReq)+'/reject',refusal(0,'REQUEST_NOT_NEEDED'),u(),'MINI'),'REJECTED',0,null);
    showRoles(await C.get('OWNER',ROOT+'/'+key2),0,[],false);
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.DUAL}`));
    await H.expect(H.http(one,'GET',ROOT,H.auth(staleOwner,'WEB',one)),401);
    await loginRoles(one,p,tokens,['DUAL']);
    assertEvent(await C.post('DUAL',path(key,first.id)+'/approve',approval(0),firstApproval,'WEB'),'APPROVED',0,1,true);
    const closed=H.ok(await C.get('OWNER',path(key2,staleReq)));assert.equal(closed.reason,'REQUEST_NOT_NEEDED');
  });
  await t.test('[示例] real OWNER-role loss while enabled, current reviewer authority and complete six-role disabled list',async()=>{
    // Advance the real fixture clock one login-rate window, still within all existing Mini TTLs.
    clock+=5*60*1000;
    const cloud='smart.aiCloudFree',all=[...ROLE_CODES].reverse(),k=u();
    const pending=assertEvent(await C.post('DUAL',req(cloud),config(0,all),k,'MINI'),'REQUESTED',0,null);
    assertEvent(await C.post('DUAL',req(cloud),config(0,[...ROLE_CODES]),k,'WEB'),'REQUESTED',0,null,true);
    const before=tokens['DUAL:MINI'];
    await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${p.org} AND user_id=${p.user.DUAL} AND role_code='OWNER'`));
    await H.expect(C.get('DUAL',ROOT),401);await loginRoles(one,p,tokens,['DUAL']);
    await H.expect(C.get('DUAL',ROOT),404);
    await H.expect(C.post('DUAL',path(key,first.id)+'/approve',approval(0),firstApproval,'MINI'),404);
    await H.expect(C.post('OWNER',path(cloud,pending.id)+'/approve',approval(0)),422);
    assertEvent(await C.post('OWNER',path(cloud,pending.id)+'/reject',refusal(0,'POLICY_NOT_ACCEPTABLE')),'REJECTED',0,null);
    await db.transaction(tx=>tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'OWNER')`));
    await H.expect(H.http(one,'GET',ROOT,{authorization:'Bearer '+before}),401);
    await loginRoles(one,p,tokens,['DUAL']);
    const next=assertEvent(await C.post('DUAL',req(cloud),config(0,all)),'REQUESTED',0,null);
    assertEvent(await C.post('OWNER',path(cloud,next.id)+'/approve',approval(0)),'APPROVED',0,1);
    showRoles(await C.get('OWNER',ROOT+'/'+cloud),1,[...ROLE_CODES]);
  });
  await t.test('[示例] actual audit/command forced rollback; FK/immutable guards, role sealing and no orphan version',async()=>{
    const before=await counts(db);
    const install=db.dialect==='sqlite'?["CREATE TRIGGER fc_test_fail BEFORE INSERT ON feature_config_command BEGIN SELECT RAISE(ABORT,'fixture failure'); END;"]:
      ["CREATE FUNCTION fc_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END; $$","CREATE TRIGGER fc_test_fail BEFORE INSERT ON feature_config_command FOR EACH ROW EXECUTE FUNCTION fc_test_fail()"];
    const drop=db.dialect==='sqlite'?['DROP TRIGGER fc_test_fail']:['DROP TRIGGER fc_test_fail ON feature_config_command','DROP FUNCTION fc_test_fail()'];
    const ddl=async rows=>db.transaction(async tx=>{for(const q of rows)await tx.execute(staticSql(q));});
    await ddl(install);
    try{await H.expect(C.post('OWNER',req(key2),config(0,['OWNER'])),500);assert.deepEqual(await counts(db),before);}finally{await ddl(drop);}
    const pending=H.ok(await C.post('OWNER',req(key2),config(0,['OWNER'])));
    const beforeReview=await counts(db);
    await ddl(install);try{await H.expect(C.post('DUAL',path(key2,pending.id)+'/approve',approval(0)),500);assert.deepEqual(await counts(db),beforeReview);showRoles(await C.get('OWNER',ROOT+'/'+key2),0,[],false);}finally{await ddl(drop);}
    const sealed=await counts(db);
    const deny=q=>assert.rejects(db.transaction(tx=>tx.execute(q)));
    await deny(sql`UPDATE feature_catalog SET status='NOT_IMPLEMENTED' WHERE key='core.master'`);
    await deny(sql`DELETE FROM feature_catalog WHERE key=${key}`);
    await deny(sql`INSERT INTO feature_catalog(key,zone,status,prerequisites_json) VALUES('delivery.invalid','delivery','NOT_IMPLEMENTED',NULL)`);
    await deny(sql`INSERT INTO permission(code) VALUES('feature.invalid')`);
    await deny(sql`INSERT INTO role_permission(role_code,permission_code) VALUES('FINANCE','feature.config.read')`);
    await deny(sql`INSERT INTO feature_flag_request_role(org_id,feature_key,request_id,role_code) VALUES(${p.org},${key2},${pending.id},'FINANCE')`);
    await deny(sql`INSERT INTO feature_flag_request_role(org_id,feature_key,request_id,role_code) VALUES(${p.org},${key2},${u()},'FINANCE')`);
    await deny(sql`DELETE FROM feature_flag_request WHERE id=${pending.id}`);
    await deny(sql`INSERT INTO feature_flag_request(id,org_id,feature_key,expected_version,state,maker_id,created_ms,role_count,request_operation,event_id) VALUES(${u()},${p.org},${key2},0,'DISABLED',${p.user.OWNER},${BigInt(Date.now())},0,'REQUESTED',${u()})`);
    await deny(sql`UPDATE feature_config_event SET actor_id=${p.user.OWNER} WHERE request_id=${first.id}`);
    await deny(sql`UPDATE feature_flag SET version=version+1 WHERE org_id=${p.org} AND feature_key=${key}`);
    await deny(sql`INSERT INTO feature_flag(org_id,feature_key,version) VALUES(${p.org},'core.master',1)`);
    await deny(sql`INSERT INTO feature_flag_decision(id,org_id,feature_key,request_id,expected_version,maker_id,reviewer_id,operation,result_version,reason,occurred_ms,event_id)
      VALUES(${u()},${p.org},${key2},${pending.id},0,${p.user.OWNER},${p.user.DUAL},'APPROVED',1,NULL,${BigInt(Date.now())},${u()})`);
    if(db.dialect==='sqlite'){
      await deny(sql`INSERT OR REPLACE INTO feature_catalog(key,zone,status,prerequisites_json) VALUES(${key},'delivery','NOT_IMPLEMENTED',NULL)`);
      await deny(sql`INSERT OR REPLACE INTO feature_flag(org_id,feature_key,version) VALUES(${p.org},${key},2)`);
    }else await deny(staticSql('TRUNCATE feature_config_event CASCADE'));
    assert.deepEqual(await counts(db),sealed);assertEvent(await C.post('DUAL',path(key2,pending.id)+'/approve',approval(0)),'APPROVED',0,1);
  });
  await t.test('[示例] same-transaction genuine mixed-role grant narrowing, scope and field intersection, existing core unaffected',async()=>{
    const user=p.user.NOROLE;
    await db.transaction(async tx=>{
      for(const role of ['FINANCE','WAREHOUSE']){
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${user},${role})`);
        await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${user},${role},${p.project.p1})`);
        await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${user},${role},${p.warehouse.w1})`);
      }
      await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${user},'FINANCE',${p.project.p2})`);
      await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${user},'FINANCE',${p.warehouse.w2})`);
    });
    await H.expect(C.get('NOROLE',ROOT+'/me'),401);await loginRoles(one,p,tokens,['NOROLE']);
    let stale;
    await svc.withReadSession('MINI',tokens['NOROLE:MINI'],async(tx,subject)=>{
      const scope={action:'inventory.read',orgId:p.org,projectIds:[p.project.p1],warehouseIds:[p.warehouse.w1]};
      const g=await authorize(tx,subject,scope);assert(g);assert.deepEqual(g.roles,['FINANCE','WAREHOUSE']);stale=g;
      const row={profile:'INVENTORY',orgId:p.org,projectId:p.project.p1,warehouseId:p.warehouse.w1,costCents:100n,costPriceE4:1000n,quantityE3:500n,secret:'never'};
      const raw=projectAuthorizedRecord(tx,g,row);assert.equal(raw.costCents,'100');
      const narrow=narrowAccess(tx,g,['WAREHOUSE','OWNER']);assert.notEqual(narrow,g);assert.deepEqual(narrow.roles,['WAREHOUSE']);
      const only=projectAuthorizedRecord(tx,narrow,row);assert.equal(only.quantityE3,'500');assert(!Object.hasOwn(only,'costCents'));assert(!Object.hasOwn(only,'costPriceE4'));assert(!Object.hasOwn(only,'secret'));assert.equal(projectAuthorizedRecord(tx,g,row).costCents,'100');
      assert.throws(()=>narrowAccess(tx,narrow,['FINANCE']),AuthorizationDenied);
      assert.throws(()=>narrowAccess(tx,g,[]),AuthorizationDenied);
      assert.throws(()=>narrowAccess(tx,g,['OWNER','OWNER']),AuthorizationDenied);
      assert.throws(()=>narrowAccess(tx,{...g},['FINANCE']),AuthorizationDenied);
      assert.throws(()=>projectAuthorizedRecord(tx,narrow,{...row,warehouseId:p.warehouse.w2}),AuthorizationDenied);
      const onlyFinance=await authorize(tx,subject,{...scope,projectIds:[p.project.p2],warehouseIds:[p.warehouse.w2]});assert(onlyFinance);assert.deepEqual(onlyFinance.roles,['FINANCE']);assert.throws(()=>narrowAccess(tx,onlyFinance,['WAREHOUSE']),AuthorizationDenied);
    });
    await svc.withReadSession('WEB',tokens['NOROLE:WEB'].cookie.split(';')[0].split('=')[1],async tx=>assert.throws(()=>narrowAccess(tx,stale,['FINANCE']),AuthorizationDenied));
    // All extended features remain disabled. Existing ordinary purchase still works.
    const b=H.base(p.project.p1),created=H.receive(await C.post('PURCHASER',b,H.po(p)),1,1,'CREATED','DRAFT');
    H.receive(await C.post('PURCHASER',b+'/'+created.id+'/submit',approval(1)),2,1,'SUBMIT','SUBMITTED');
    H.receive(await C.post('OWNER',b+'/'+created.id+'/approve',approval(2)),3,1,'APPROVE','APPROVED');
    assert.equal(H.ok(await C.get('FINANCE',b+'/'+created.id)).grossCents,'6750');
    assert.deepEqual(await H.counts(db,H.balanceQueries),Array(5).fill(0n));
  });
}

/** Fixed, synthetic original-reference rows only, NOT a general DB backup or data migration tool. */
async function cloneRefs(from,to){
  const db=from.db;
  const attachments=await db.read(sql`SELECT * FROM attachment ORDER BY id`),records=await db.read(sql`SELECT * FROM evidence_record ORDER BY id`),
    versions=await db.read(sql`SELECT * FROM evidence_version ORDER BY version`),events=await db.read(sql`SELECT * FROM evidence_event ORDER BY revision`);
  await to.db.transaction(async tx=>{
    for(const r of attachments)await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${r.id},${r.org_id},${r.project_id},${r.uploader_id},${r.object_key},${r.sha256},${fieldBigInt(r.byte_length)},${r.mime},${fieldBigInt(r.created_ms)},${r.status})`);
    for(const r of records)await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version) VALUES(${r.id},${r.org_id},${r.project_id},${r.source_supplier_id},${r.scope_kind},${r.type},${r.manufacturer_id},${r.sku_id},${r.batch_no},${r.production_date},${fieldBigInt(r.initial_version)})`);
    for(const r of versions)await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${r.maker_id},${r.attachment_id},${fieldBigInt(r.created_revision)},${r.document_no},${r.issuer},${r.issued_on},${r.valid_from},${r.end_date},${r.end_boundary},${r.end_exclusive},${r.applicable_scope})`);
    for(const r of events)await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${fieldBigInt(r.revision)},${r.actor_id},${r.request_id},${r.operation},${r.before_state},${r.after_state},${r.reason},${fieldBigInt(r.occurred_ms)})`);
  });
}
export async function runFeatureUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=H.plan(),tokens={},rate=randomBytes(32),clock=Date.now();
  const svc=AuthSessions.fixture(db,CONFIRM,rate,()=>clock),others=[];
  let ep,C,doc,versionPath,poId,manifest10,manifest11,target10,target11,previous,snapBefore,oldUsers,oldEdges,oldActions;
  const pdf=H.examplePdf(),b=H.base(p.project.p1),records='/api/v1/core/projects/'+p.project.p1+'/evidence-records',rawRoot='/api/v1/core/projects/'+p.project.p1+'/evidence-attachments';
  t.after(async()=>{try{if(ep)await ep.app.close();for(const f of others)await f.close();}finally{await fixture.close();}});
  const retained=H.oldQueries.filter(q=>!q.sqlite.includes('FROM app_user')&&!q.sqlite.includes('FROM permission')&&!q.sqlite.includes('FROM role_permission')).concat([
    sql`SELECT * FROM purchase_order ORDER BY id`,sql`SELECT * FROM purchase_order_revision ORDER BY header_id,content_version`,
    sql`SELECT * FROM purchase_order_revision_line ORDER BY header_id,content_version,position`,sql`SELECT * FROM purchase_order_event ORDER BY header_id,header_version`,
    sql`SELECT * FROM purchase_order_command ORDER BY org_id,project_id,actor_id,operation,idem_key`,sql`SELECT * FROM employee_credential ORDER BY user_id`]);
  const snapshot=()=>Promise.all(retained.map(q=>db.read(q)));
  await t.test('[示例] populated exact 01000 old real approved purchase and evidence PDF, six-role old sessions, exact 10→10 referenced-byte restore',async()=>{
    previous=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(previous.length,10);assert.equal(previous[9].migration_name,'20261230001000_core_purchase_order');
    await H.seed(db,p);await H.credentials(db,p,[...ROLE_CODES,'DUAL']);await H.seedPosting(db,p);
    // Stop an existing foreign OWNER to confirm migration precisely increments even disabled OWNER memberships.
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.foreign} AND id=${p.user.FOREIGN_OWNER}`));
    ep=await H.endpoint(svc,store);await loginRoles(ep,p,tokens,[...ROLE_CODES,'DUAL']);C=httpClients(ep,tokens);
    await H.expect(C.get('OWNER',ROOT+'/me'),404);await H.expect(C.post('OWNER',req(key),config(0)),404);
    const raw=H.ok(await H.http(ep,'POST',rawRoot,{...C.headers('PURCHASER','MINI',true),'idempotency-key':u(),'content-type':'application/pdf'},pdf));
    doc=H.ok(await C.post('PURCHASER',records,{scopeKind:'SUPPLIER_SUBJECT',type:'BUSINESS_LICENSE',supplierId:p.supplier.s1,attachmentId:raw.id,documentNo:'[示例] old 01000 document',issuer:'[示例] 签发',issuedOn:'2020-01-01',validFrom:'2020-01-01',endDate:'2099-12-31',endBoundary:'INCLUSIVE_DATE',applicableScope:'[示例] 旧证范围'}));
    versionPath=records+'/'+doc.recordId+'/versions/1';
    assert.equal(H.ok(await C.post('PURCHASER',versionPath+'/submit',{expectedRevision:'1'})).revision,'2');
    assert.equal(H.ok(await C.post('ADMIN',versionPath+'/approve',{expectedRevision:'2'},u(),'MINI')).revision,'3');
    assert.deepEqual((await C.get('ADMIN',versionPath+'/download','MINI')).data,pdf);
    const po=H.receive(await C.post('PURCHASER',b,H.po(p)),1,1,'CREATED','DRAFT');poId=po.id;
    H.receive(await C.post('PURCHASER',b+'/'+po.id+'/submit',approval(1)),2,1,'SUBMIT','SUBMITTED');
    H.receive(await C.post('OWNER',b+'/'+po.id+'/approve',approval(2),u(),'MINI'),3,1,'APPROVE','APPROVED');
    assert.equal(H.ok(await C.get('FINANCE',b+'/'+po.id,'MINI')).grossCents,'6750');
    await ep.app.close();ep=null;
    snapBefore=await snapshot();assert(snapBefore.every(x=>x.length>0));
    oldUsers=await db.read(sql`SELECT * FROM app_user ORDER BY id`);oldActions=await db.read(sql`SELECT code FROM permission ORDER BY code`);oldEdges=await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`);
    const oldExpected=ACTION_CODES.filter(x=>!x.startsWith('feature.config.')&&!x.startsWith('compliance.policy.')&&!x.startsWith('receipt.disposition.')&&!x.startsWith('customer.grade.')&&!afterGradeAction(x));
    assert.deepEqual(oldActions.map(x=>x.code),[...oldExpected].sort());assert.deepEqual(oldEdges.map(x=>x.role_code+':'+x.permission_code),oldExpected.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    manifest10=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest10.format,'XPH_EVIDENCE_V2');assert.equal(manifest10.schema.length,10);assert.equal(manifest10.bindings.length,1);
    assert.deepEqual(await readFile(join(store.fixtureRootForTests(),manifest10.objects[0].objectKey)),pdf);
    target10=await createFixture({throughPurchase:true});others.push(target10);await H.seed(target10.db,p);await cloneRefs(fixture,target10);
    assert.deepEqual(await readdir(target10.evidenceStore.fixtureRootForTests()),[]);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target10.db,target10.evidenceStore,manifest10,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target10.db,target10.evidenceStore,CONFIRM),manifest10);
  });
  await t.test('[示例] actual 10→11 nonempty preserve all history, only OWNER auth versions +1 and exact new catalog; old core unchanged',async()=>{
    await fixture.migrate();const h=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(h.length,11);assert.equal(h[10].migration_name,'20261230001100_core_feature_configuration');assert.deepEqual(h.slice(0,10),previous);
    const ownerIds=new Set((await db.read(sql`SELECT user_id FROM user_role WHERE role_code='OWNER'`)).map(x=>x.user_id));
    const expected=oldUsers.map(x=>({...x,auth_version:db.dialect==='sqlite'?fieldBigInt(x.auth_version)+(ownerIds.has(x.id)?1n:0n):String(fieldBigInt(x.auth_version)+(ownerIds.has(x.id)?1n:0n))}));
    assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
    assert.deepEqual(await snapshot(),snapBefore);assert.deepEqual(await counts(db),Array(7).fill(0n));
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(x=>x.code),ACTION_CODES.filter(x=>!x.startsWith('compliance.policy.')&&!x.startsWith('receipt.disposition.')&&!x.startsWith('customer.grade.')&&!afterGradeAction(x)).sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(x=>x.role_code+':'+x.permission_code),ACTION_CODES.filter(x=>!x.startsWith('compliance.policy.')&&!x.startsWith('receipt.disposition.')&&!x.startsWith('customer.grade.')&&!afterGradeAction(x)).flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),h);
    assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
    assert.deepEqual(await snapshot(),snapBefore);
    ep=await H.endpoint(svc,store);C=httpClients(ep,tokens);
    for(const r of [...ROLE_CODES,'DUAL'])for(const ch of ['WEB','MINI']){
      const old=C.get(r,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch);
      if(r==='OWNER'||r==='DUAL')await H.expect(old,401);else assert.equal(H.ok(await old).userId,p.user[r]);
    }
    await loginRoles(ep,p,tokens,['OWNER','DUAL']);
    showRoles(await C.get('OWNER',ROOT+'/'+key),0,[],false);
    assert.equal(H.ok(await C.get('OWNER',b+'/'+poId,'MINI')).status,'APPROVED');
    assert.equal(H.ok(await C.get('FINANCE',b+'/'+poId)).grossCents,'6750');
    assert.equal(H.ok(await C.get('ADMIN',records+'/'+doc.recordId)).reviewState,'APPROVED');
    assert.deepEqual((await C.get('PURCHASER',versionPath+'/download','MINI')).data,pdf);
    assert.equal(fieldBigInt((await db.read(sql`SELECT total_cents FROM journal_event`))[0].total_cents),9007199254740993n);
    await ep.app.close();ep=null;
  });
  await t.test('[示例] exact 11→11 reference restoration, all 8/9/10/11 incompatible manifest prefixes rejected; original bytes unchanged',async()=>{
    manifest11=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest11.schema.length,11);assert.equal(manifest11.format,'XPH_EVIDENCE_V2');
    assert.deepEqual(manifest11.schema.slice(0,10),manifest10.schema);assert.deepEqual(manifest11.objects,manifest10.objects);assert.deepEqual(manifest11.bindings,manifest10.bindings);assert.notEqual(manifest11.waterpoint,manifest10.waterpoint);
    target11=await createFixture({throughFeatureConfiguration:true});others.push(target11);await H.seed(target11.db,p);await cloneRefs(fixture,target11);
    assert.deepEqual(await restoreEvidenceFixture(db,store,target11.db,target11.evidenceStore,manifest11,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target11.db,target11.evidenceStore,CONFIRM),manifest11);
    const old8=await createFixture({throughEvidence:true}),old9=await createFixture({throughRegister:true});others.push(old8,old9);
    const pairs=[[old8,await buildEvidenceManifest(old8.db,old8.evidenceStore,CONFIRM)],[old9,await buildEvidenceManifest(old9.db,old9.evidenceStore,CONFIRM)],[target10,manifest10],[target11,manifest11]];
    assert.deepEqual(pairs.map(x=>x[1].schema.length),[8,9,10,11]);
    for(let i=0;i<pairs.length;i++)for(let j=0;j<pairs.length;j++)if(i!==j){
      const [source,manifest]=pairs[i],[target]=pairs[j];await assert.rejects(restoreEvidenceFixture(source.db,source.evidenceStore,target.db,target.evidenceStore,manifest,CONFIRM));
    }
    for(const f of [fixture,target10,target11])assert.deepEqual(await readFile(join(f.evidenceStore.fixtureRootForTests(),manifest11.objects[0].objectKey)),pdf);
  });
}
