import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:net';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ROLE_CODES,ACTION_CODES,definition,authorize,loadEnabledSubject,sql,fieldBigInt,recordFoundationPosting,executeMasterCommand,executeSkuCommand,executePartyCommand,listOwnedProjectSuppliers,readOwnedProjectSupplier} from '../../packages/db/dist/index.js';
import {setFixturePassword} from '../../packages/db/dist/fixture.js';
const CONFIRM='ISOLATED_TEST_ONLY',base='/api/v1/core/master',suppliers=base+'/suppliers',manufacturers=base+'/manufacturers',projects=base+'/projects';
const active={status:'ACTIVE',validFrom:'2000-01-01',validUntilExclusive:null};
const party=(code,more={})=>({code,name:'[示例] '+code,status:'ACTIVE',...more});
const link=(supplierId,more={})=>({supplierId,...active,...more});
const channel=(manufacturerId,more={})=>({manufacturerId,...active,...more});
const projectLinks=(pid,sid)=>projects+'/'+pid+'/supplier-links'+(sid?'/'+sid:'');
const channels=(sid,mid)=>suppliers+'/'+sid+'/manufacturer-links'+(mid?'/'+mid:'');
const selected=(pid,sid)=>projects+'/'+pid+'/suppliers'+(sid?'/'+sid:'');
const actualM=(pid,sid,mid)=>selected(pid,sid)+'/manufacturers'+(mid?'/'+mid:'');
const fresh=()=>randomBytes(24).toString('base64url');
async function server(service){
  const temp=createServer();await new Promise((resolve,reject)=>{temp.once('error',reject);temp.listen(0,'127.0.0.1',resolve);});const port=temp.address().port;await new Promise((resolve,reject)=>temp.close(e=>e?reject(e):resolve()));
  const origin='http://127.0.0.1:'+port,app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin}});try{await app.listen({host:'127.0.0.1',port});}catch(e){await app.close();throw e;}return {origin,app};
}
async function http(ep,method,path,headers={},data){
  const init={method,headers:{...headers}};if(data!==undefined){init.headers['content-type']??='application/json';init.body=JSON.stringify(data);}const response=await fetch(ep.origin+path,init),body=await response.json();assert.equal(response.headers.get('x-request-id'),body.requestId);assert.equal(response.headers.get('cache-control'),'no-store');return {status:response.status,data:body,response};
}
function cookies(response){const lines=response.headers.getSetCookie(),s=lines.find(l=>l.startsWith('__Host-xph_session=')),c=lines.find(l=>l.startsWith('__Host-xph_csrf='));assert(s&&c&&s.includes('HttpOnly')&&s.includes('Secure')&&s.includes('SameSite=Strict'));return {cookie:s.split(';')[0]+'; '+c.split(';')[0],csrf:c.split(';')[0].slice('__Host-xph_csrf='.length)};}
const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
async function expect(p,status){const r=await p;assert.equal(r.status,status,JSON.stringify(r.data));return r.data;}
async function count(db,q){return fieldBigInt((await db.read(q))[0].n);}
async function counts(db){return Promise.all([sql`SELECT COUNT(*) AS n FROM supplier`,sql`SELECT COUNT(*) AS n FROM manufacturer`,sql`SELECT COUNT(*) AS n FROM project_supplier`,sql`SELECT COUNT(*) AS n FROM supplier_manufacturer`,sql`SELECT COUNT(*) AS n FROM party_master_audit_event`,sql`SELECT COUNT(*) AS n FROM party_master_command`].map(q=>count(db,q)));}
async function historical(db){return Promise.all([sql`SELECT * FROM posting_event ORDER BY id`,sql`SELECT * FROM journal_event ORDER BY posting_id`,sql`SELECT * FROM journal_line ORDER BY id`,sql`SELECT * FROM idempotency ORDER BY posting_id`,sql`SELECT * FROM outbox ORDER BY posting_id`,sql`SELECT * FROM doc_header ORDER BY id`,sql`SELECT * FROM doc_line ORDER BY id`,sql`SELECT * FROM customer ORDER BY id`,sql`SELECT * FROM project_customer ORDER BY org_id,project_id,customer_id`,sql`SELECT * FROM master_audit_event ORDER BY id`,sql`SELECT * FROM master_command ORDER BY org_id,actor_id,operation,idem_key`,sql`SELECT * FROM sku ORDER BY id`,sql`SELECT * FROM sku_unit ORDER BY id`,sql`SELECT * FROM sku_unit_version ORDER BY org_id,sku_id,unit_id,version`,sql`SELECT * FROM project_sku ORDER BY org_id,project_id,sku_id`,sql`SELECT * FROM sku_master_audit_event ORDER BY id`,sql`SELECT * FROM sku_master_command ORDER BY org_id,actor_id,operation,idem_key`].map(q=>db.read(q)));}
async function seedOld(db,org,pid,owner,buyer,finance){
  const header=randomUUID(),line=randomUUID();
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${header},${org},${pid},'TEST',${'EX_HIST_'+randomUUID()},'APPROVED',1,${buyer},${owner})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${org},${pid},${header},1)`);
  });
  await recordFoundationPosting(db,{orgId:org,projectId:pid,sourceLineId:line,actorId:finance,eventKind:'FOUNDATION_TEST',occurrence:randomUUID(),expectedVersion:1,idempotencyKey:randomUUID(),businessDay:'2026-12-30',lines:[{accountCode:'EX_D',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'EX_C',debitCents:'0',creditCents:'9007199254740993'}]});
  return db.transaction(async tx=>{
    const s=await loadEnabledSubject(tx,org,owner);
    const customer=await executeMasterCommand(tx,s,'CUSTOMER_CREATE',{},party('EX_OLD_CUSTOMER'),randomUUID(),randomUUID());
    await executeMasterCommand(tx,s,'LINK_CREATE',{projectId:pid},{customerId:customer.customerId,...active},randomUUID(),randomUUID());
    const sku=await executeSkuCommand(tx,s,'SKU_CREATE',{}, {code:'EX_OLD_SKU',name:'[示例] 旧SKU',spec:'旧规格',status:'ACTIVE',baseUnitCode:'KG',baseUnitName:'千克',baseUnitEffectiveFrom:'2000-01-01'},randomUUID(),randomUUID());
    const unit=await executeSkuCommand(tx,s,'UNIT_CREATE',{skuId:sku.skuId},{code:'CASE',name:'[示例] 箱',status:'ACTIVE',effectiveFrom:'2000-01-01',numerator:'12',denominator:'1'},randomUUID(),randomUUID());
    await executeSkuCommand(tx,s,'LINK_CREATE',{projectId:pid},{skuId:sku.skuId,...active},randomUUID(),randomUUID());
    return {skuId:sku.skuId,unitId:unit.unitId,baseUnitId:sku.unitId};
  });
}

export async function runPartySuite(t,fixture){
  const {db}=fixture,org=randomUUID(),foreignOrg=randomUUID(),p1=randomUUID(),p2=randomUUID(),pool=randomUUID(),overhead=randomUUID(),unconfigured=randomUUID(),futureProject=randomUUID(),foreignP=randomUUID();
  const roles=[...ROLE_CODES,'DUAL_BAD','DUAL_OK','NOSCOPE','NOROLE','FOREIGN'],people=Object.fromEntries(roles.map(r=>[r,randomUUID()])),pw=Object.fromEntries(roles.map(r=>[r,fresh()]));
  const ids={},web={},mini={},rateKey=randomBytes(32),clock=Date.now();let one,two,old,seedKey;
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();}finally{await fixture.close();}});
  const company=r=>r==='FOREIGN'?foreignOrg:org,orgCode=r=>r==='FOREIGN'?'EX_PARTY_FOREIGN':'EX_PARTY',loginName=r=>'example_party_'+r.toLowerCase();
  const headers=(r,ch='WEB',write=false,ep=one)=>ch==='WEB'?{cookie:web[r].cookie,...(write?{origin:ep.origin,'x-csrf-token':web[r].csrf}:{})}:{authorization:'Bearer '+mini[r]};
  const get=(r,path,ch='WEB',ep=one)=>http(ep,'GET',path,headers(r,ch,false,ep));
  const write=(r,m,path,b,k=randomUUID(),ch='WEB',ep=one)=>http(ep,m,path,{...headers(r,ch,true,ep),'idempotency-key':k},b);
  const act=(m,path,b,k=randomUUID(),ch='WEB',ep=one)=>write('OWNER',m,path,b,k,ch,ep);
  async function signIn(r,ch){const response=await http(one,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:one.origin}:{},{orgCode:orgCode(r),login:loginName(r),password:pw[r]});const out=ok(response);if(ch==='WEB')web[r]=cookies(response.response);else mini[r]=out.accessToken;const me=ok(await http(one,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',headers(r,ch)));assert.equal(me.orgId,company(r));assert.equal(me.userId,people[r]);}
  await t.test('[示例] actual six migrations, single new OWNER action exact catalog, no seed, real six-role Web/Mini separate identities',async()=>{
    assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n,0n]);const history=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);assert.equal(history.length,29);assert.equal(history[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(history[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(history[26].migration_name,'20261230002700_core_inventory_count');assert.equal(history[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(history[24].migration_name,'20261230002500_smart_text_intake');assert.equal(history[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(history[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(history[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(history[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(history[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(history[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(history[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(history[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(history[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(history[14].migration_name,'20261230001500_core_customer_grade');assert.equal(history[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(history[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(history[11].migration_name,'20261230001200_core_receipt_arrival');assert.equal(history[10].migration_name,'20261230001100_core_feature_configuration');assert.equal(history[5].migration_name,'20261230000600_core_supplier_manufacturer');assert.equal(history[6].migration_name,'20261230000700_core_warehouse_master');assert.equal(history[7].migration_name,'20261230000800_core_evidence_attachment');assert.equal(history[8].migration_name,'20261230000900_core_evidence_register_review');assert.equal(history[9].migration_name,'20261230001000_core_purchase_order');
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    const map=(await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code);
    assert.deepEqual(map.sort(),ACTION_CODES.flatMap(a=>definition(a).roles.map(role=>role+':'+a)).sort());assert.deepEqual(map.filter(x=>x.endsWith(':master.party.maintain')),['OWNER:master.party.maintain']);
    await db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EX_PARTY'),(${foreignOrg},'EX_PARTY_FOREIGN')`);
      for(const [pid,o,c,k,from] of [[p1,org,'EX_P1','BUSINESS','2000-01-01'],[p2,org,'EX_P2','BUSINESS','2000-01-01'],[pool,org,'EX_POOL','COMMON_POOL','2000-01-01'],[overhead,org,'EX_OVERHEAD','OVERHEAD','2000-01-01'],[unconfigured,org,'EX_OLD',null,'2000-01-01'],[futureProject,org,'EX_FUTURE','BUSINESS','9999-01-01'],[foreignP,foreignOrg,'EX_P1','BUSINESS','2000-01-01']]){
        await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${pid},${o},${c})`);if(k)await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES(${o},${pid},${'[示例] '+c},${k},'ACTIVE',${from},NULL,1)`);
      }
      for(const r of roles){const o=company(r),u=people[r];await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${u},${o},${loginName(r)},1)`);const rr=r==='FOREIGN'?['OWNER']:r==='DUAL_BAD'||r==='DUAL_OK'?['ADMIN','PURCHASER']:r==='NOSCOPE'?['PURCHASER']:r==='NOROLE'?[]:[r];
        for(const k of rr){await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${u},${k})`);if(k==='OWNER'||r==='NOSCOPE')continue;
          const assigned=r==='DUAL_BAD'?(k==='ADMIN'?[p1,pool]:[p2]):r==='DUAL_OK'?(k==='ADMIN'?[p2]:[p1,pool]):[p1,pool];for(const p of assigned)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${u},${k},${p})`);
        }
      }
    });
    await seedOld(db,org,p1,people.OWNER,people.PURCHASER,people.FINANCE);old=await historical(db);assert.equal(old[0].length,1);assert.equal(old[11].length,1);
    for(const r of roles)await setFixturePassword(db,CONFIRM,company(r),people[r],pw[r]);
    const def=buildApp();try{assert.equal((await def.inject({method:'GET',url:suppliers})).statusCode,404);}finally{await def.close();}
    one=await server(AuthSessions.fixture(db,CONFIRM,rateKey,()=>clock));two=await server(AuthSessions.fixture(fixture.fork(),CONFIRM,rateKey,()=>clock));
    for(const r of roles)for(const ch of ['WEB','MINI'])await signIn(r,ch);
    assert.equal(ok(await get('OWNER',suppliers)).total,'0');assert.equal(ok(await get('OWNER',manufacturers)).total,'0');
  });
  await t.test('[示例] owner canonical parties independent code namespaces and same name not merged, cross-company, idempotent response and strict no-contact fields',async()=>{
    seedKey=randomUUID();const body=party('EX_CODE',{name:'[示例] 同一法人名称'}),s=ok(await act('POST',suppliers,body,seedKey));ids.s1=s.supplierId;assert.equal(s.manufacturerId,null);assert.equal(s.projectId,null);assert.equal(s.versionType,'SUPPLIER');assert.equal(s.version,'1');assert.equal(s.replayed,false);
    assert.deepEqual(Object.keys(s).sort(),['supplierId','manufacturerId','projectId','version','versionType','replayed','requestId'].sort());
    const before=await counts(db),replay=ok(await act('POST',suppliers,{status:body.status,name:body.name,code:body.code},seedKey,'MINI',two));assert.equal(replay.supplierId,ids.s1);assert(replay.replayed);assert.deepEqual(await counts(db),before);
    await expect(act('POST',suppliers,{...body,name:'[示例] 异体'},seedKey),409);await expect(act('POST',suppliers,body),409);await expect(act('POST',suppliers,{...body,phone:'000'}),400);
    ids.s2=ok(await act('POST',suppliers,party('EX_OTHER',{name:body.name}))).supplierId;
    ids.m1=ok(await act('POST',manufacturers,body,randomUUID(),'MINI')).manufacturerId;
    ids.m2=ok(await act('POST',manufacturers,party('EX_OTHER',{name:body.name}))).manufacturerId;
    assert.equal(new Set([ids.s1,ids.s2,ids.m1,ids.m2]).size,4);
    for(const [k,c,more] of [['sFuture','EX_FUTURE',{}],['sExpired','EX_EXPIRED',{}],['sStopped','EX_STOPPED',{}],['sUnbound','EX_UNBOUND',{}],['sNoChannel','EX_NO_CHANNEL',{}],['sDisabled','EX_DISABLED',{status:'INACTIVE'}]])ids[k]=ok(await act('POST',suppliers,party(c,more))).supplierId;
    for(const [k,c,more] of [['mFuture','EX_FUTURE',{}],['mExpired','EX_EXPIRED',{}],['mStopped','EX_STOPPED',{}],['mNoChannel','EX_NO_CHANNEL',{}],['mDisabled','EX_DISABLED',{status:'INACTIVE'}]])ids[k]=ok(await act('POST',manufacturers,party(c,more))).manufacturerId;
    ids.sf=ok(await write('FOREIGN','POST',suppliers,body,randomUUID(),'MINI',two)).supplierId;ids.mf=ok(await write('FOREIGN','POST',manufacturers,body,randomUUID(),'MINI',two)).manufacturerId;
    assert.equal(ok(await get('OWNER',suppliers+'?limit=1')).total,'8');assert.equal(ok(await get('OWNER',manufacturers+'?limit=1')).total,'7');
    const first=ok(await get('OWNER',suppliers+'?limit=1')).items[0];assert.equal(ok(await get('OWNER',suppliers+'?limit=200&after='+first.id,'MINI')).items.length,7);
    assert.equal(ok(await get('OWNER',suppliers+'/'+ids.sDisabled)).item.status,'INACTIVE');assert.equal(ok(await get('OWNER',manufacturers+'/'+ids.mDisabled)).item.status,'INACTIVE');
    await expect(get('OWNER',suppliers+'/'+ids.sf),404);await expect(get('FOREIGN',manufacturers+'/'+ids.m1),404);await expect(get('OWNER',suppliers+'?limit=201'),400);await expect(get('OWNER',manufacturers+'/'+ids.m1+'?qualification=true'),400);
    const info=ok(await get('OWNER',manufacturers+'/'+ids.m1)).item;assert.deepEqual(Object.keys(info).sort(),['id','orgId','manufacturerId','code','name','status','version'].sort());
    const patch=ok(await act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:'1',name:'[示例] 实际渠道商'}));assert.equal(patch.version,'2');await expect(act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:'1',name:'陈旧'}),409);await expect(act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:'2',name:'[示例] 实际渠道商'}),422);await expect(act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:'2',code:'CHANGE'}),400);
    for(const path of [suppliers,manufacturers]){await expect(act('POST',path,party('EX_BAD',{name:'A\u0000B'})),400);await expect(act('POST',path,party('EX_BAD',{name:'A\u007fB'})),400);}
    for(const r of roles.filter(x=>x!=='OWNER'&&x!=='FOREIGN'))for(const ch of ['WEB','MINI']){await expect(get(r,suppliers,ch),403);await expect(get(r,manufacturers,ch),403);await expect(write(r,'POST',suppliers,party('EX_DENIED'),randomUUID(),ch),403);await expect(write(r,'PATCH',manufacturers+'/'+ids.m1,{expectedVersion:'1',name:'[示例] 越权'},randomUUID(),ch),403);}
    await db.transaction(async tx=>{const buyer=await loadEnabledSubject(tx,org,people.PURCHASER);assert(await authorize(tx,buyer,{orgId:org,action:'supplier.maintain',projectIds:[p1]}));assert.equal(await authorize(tx,buyer,{orgId:org,action:'master.party.maintain'}),null);});
  });
  await t.test('[示例] explicit project suppliers and many-to-many actual manufacturer channels, no inference, wrong org/project and invalid dates',async()=>{
    for(const [p,s,o] of [[p1,ids.s1,{}],[p1,ids.s2,{}],[p1,ids.sFuture,{validFrom:'9999-01-01'}],[p1,ids.sExpired,{validUntilExclusive:'2001-01-01'}],[p1,ids.sStopped,{status:'INACTIVE'}],[p1,ids.sNoChannel,{}],[p2,ids.s2,{}],[pool,ids.s1,{}],[futureProject,ids.s1,{}]])ok(await act('POST',projectLinks(p),link(s,o)));
    for(const [s,m,o] of [[ids.s1,ids.m1,{}],[ids.s1,ids.m2,{}],[ids.s2,ids.m1,{}],[ids.s1,ids.mFuture,{validFrom:'9999-01-01'}],[ids.s1,ids.mExpired,{validUntilExclusive:'2001-01-01'}],[ids.s1,ids.mStopped,{status:'INACTIVE'}],[ids.sUnbound,ids.m1,{}]])ok(await act('POST',channels(s),channel(m,o)));
    ok(await write('FOREIGN','POST',projectLinks(foreignP),link(ids.sf),randomUUID(),'MINI'));ok(await write('FOREIGN','POST',channels(ids.sf),channel(ids.mf),randomUUID(),'MINI'));
    assert.equal((await db.read(sql`SELECT supplier_id FROM supplier_manufacturer WHERE org_id=${org} AND manufacturer_id=${ids.m1}`)).length,3);
    await expect(act('POST',projectLinks(p1),link(ids.s1)),409);await expect(act('POST',channels(ids.s1),channel(ids.m1)),409);
    for(const p of [overhead,unconfigured,foreignP,randomUUID()])await expect(act('POST',projectLinks(p),link(ids.s1)),404);
    await expect(act('POST',projectLinks(p1),link(ids.sf)),404);await expect(act('POST',channels(ids.s1),channel(ids.mf)),404);await expect(act('POST',channels(ids.sf),channel(ids.m1)),404);
    await expect(act('POST',projectLinks(p1),link(ids.sDisabled,{status:'INACTIVE'})),422);await expect(act('POST',channels(ids.s1),channel(ids.mDisabled,{status:'INACTIVE'})),422);
    await expect(act('POST',projectLinks(p1),link(ids.sUnbound,{validFrom:'2026-02-30'})),422);await expect(act('POST',channels(ids.s2),channel(ids.m2,{validUntilExclusive:'2000-01-01'})),422);
    await expect(write('PURCHASER','POST',projectLinks(p1),link(ids.sUnbound)),403);await expect(write('PURCHASER','POST',channels(ids.s2),channel(ids.m2)),403);
    const projectRows=ok(await get('OWNER',projectLinks(p1)+'?limit=1','MINI'));assert.equal(projectRows.total,'6');const next=ok(await get('OWNER',projectLinks(p1)+'?limit=200&after='+projectRows.items[0].id));assert.equal(next.items.length,5);assert.equal(next.total,'6');
    assert.equal(ok(await get('OWNER',channels(ids.s1)+'?limit=1')).total,'5');
    assert.equal(ok(await get('OWNER',channels(ids.sNoChannel))).total,'0');
    await expect(get('OWNER',projectLinks(overhead)),404);await expect(get('OWNER',projectLinks(unconfigured)),404);await expect(get('OWNER',channels(ids.s1,ids.mf)),404);
    await expect(get('OWNER',channels(ids.s1,ids.m1)+'?supplierId='+ids.s2),400);
  });
  await t.test('[示例] real role and project supplier.read scope on both channels; selected manufacturers only through current legitimate channel, no price/credential/quality claims',async()=>{
    const before=await counts(db);for(const r of ROLE_CODES)for(const ch of ['WEB','MINI']){
      if(r==='OWNER'||r==='PURCHASER'){
        const l=ok(await get(r,selected(p1)+'?limit=1',ch));assert.equal(l.total,'3');assert.equal(l.items.length,1);const l2=ok(await get(r,selected(p1)+'?limit=200&after='+l.items[0].id,ch));assert.equal(l2.items.length,2);assert.equal(l2.total,'3');
        const item=ok(await get(r,selected(p1,ids.s1),ch)).item;assert.deepEqual(Object.keys(item).sort(),['id','orgId','projectId','projectKind','supplierId','code','name','status','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'].sort());
        const ml=ok(await get(r,actualM(p1,ids.s1)+'?limit=1',ch));assert.equal(ml.total,'2');assert.equal(ml.items.length,1);const ml2=ok(await get(r,actualM(p1,ids.s1)+'?limit=1&after='+ml.items[0].id,ch));assert.equal(ml2.total,'2');assert.equal(ml2.items.length,1);
        const m=ok(await get(r,actualM(p1,ids.s1,ids.m1),ch)).item;assert.deepEqual(Object.keys(m).sort(),['id','orgId','projectId','projectKind','supplierId','manufacturerId','code','name','status','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive','channelStatus','channelVersion','channelValidFrom','channelValidUntilExclusive'].sort());assert.equal(m.supplierId,ids.s1);assert.equal(m.manufacturerId,ids.m1);assert.equal(m.projectKind,'BUSINESS');
        assert.equal(ok(await get(r,actualM(p1,ids.s2,ids.m1),ch)).item.manufacturerId,ids.m1);assert.equal(ok(await get(r,actualM(p1,ids.sNoChannel),ch)).total,'0');
        assert.equal(ok(await get(r,actualM(pool,ids.s1,ids.m1),ch)).item.projectKind,'COMMON_POOL');
        for(const mid of [ids.mFuture,ids.mExpired,ids.mStopped,ids.mNoChannel,ids.mDisabled,ids.mf,randomUUID()])await expect(get(r,actualM(p1,ids.s1,mid),ch),404);
        for(const sid of [ids.sFuture,ids.sExpired,ids.sStopped,ids.sUnbound,ids.sDisabled,ids.sf,randomUUID()]){await expect(get(r,selected(p1,sid),ch),404);await expect(get(r,actualM(p1,sid),ch),404);}
        await expect(get(r,actualM(p1,ids.s2,ids.m2),ch),404);await expect(get(r,actualM(foreignP,ids.sf,ids.mf),ch),404);await expect(get(r,selected(overhead),ch),404);await expect(get(r,selected(unconfigured),ch),404);await expect(get(r,selected(futureProject),ch),404);
        if(r==='PURCHASER'){await expect(get(r,selected(p2,ids.s2),ch),404);await expect(get(r,actualM(p2,ids.s2,ids.m1),ch),404);await expect(get(r,channels(ids.s1),ch),403);await expect(get(r,projectLinks(p1),ch),403);}
      }else{await expect(get(r,selected(p1),ch),404);await expect(get(r,actualM(p1,ids.s1,ids.m1),ch),404);await expect(get(r,selected(pool),ch),404);}
    }
    for(const ch of ['WEB','MINI']){for(const r of ['DUAL_BAD','NOSCOPE','NOROLE'])await expect(get(r,actualM(p1,ids.s1,ids.m1),ch),404);assert.equal(ok(await get('DUAL_BAD',actualM(p2,ids.s2,ids.m1),ch)).item.id,ids.m1);assert.equal(ok(await get('DUAL_OK',actualM(p1,ids.s1,ids.m1),ch)).item.id,ids.m1);await expect(get('FOREIGN',actualM(p1,ids.s1,ids.m1),ch),404);assert.equal(ok(await get('FOREIGN',actualM(foreignP,ids.sf,ids.mf),ch)).item.id,ids.mf);}
    await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m1)+'?price=1'),400);await expect(get('PURCHASER',actualM(p1,ids.s1)+'?limit=201'),400);assert.deepEqual(await counts(db),before);
    // Both owner actions genuinely required, even when one migration-owned edge is removed in a rollback-only fixture.
    for(const missing of ['master.party.maintain','master.project.maintain'])await assert.rejects(db.transaction(async tx=>{
      if(db.dialect==='sqlite')await tx.execute(sql`DROP TRIGGER guard_role_permission_delete`);else await tx.execute(sql`DROP TRIGGER guard_role_permission_catalog ON role_permission`);await tx.execute(sql`DELETE FROM role_permission WHERE role_code='OWNER' AND permission_code=${missing}`);
      const owner=await loadEnabledSubject(tx,org,people.OWNER);assert.equal(await authorize(tx,owner,{orgId:org,action:missing}),null);assert(await authorize(tx,owner,{orgId:org,action:missing==='master.party.maintain'?'master.project.maintain':'master.party.maintain'}));
      await assert.rejects(listOwnedProjectSuppliers(tx,owner,p1),e=>e.statusCode===403);await assert.rejects(readOwnedProjectSupplier(tx,owner,p1,ids.s1),e=>e.statusCode===403);await assert.rejects(executePartyCommand(tx,owner,'PROJECT_LINK_PATCH',{projectId:p1,supplierId:ids.s1},{expectedVersion:'1',status:'INACTIVE'},randomUUID(),randomUUID()),e=>e.statusCode===403);throw new Error('fixture rollback edge');
    }),/fixture rollback edge/);
  });
  await t.test('[示例] owner history maintenance across real clients: future/expired/inactive relationships restored with returned CAS, parent inactive retains history',async()=>{
    const pre=await counts(db);for(const sid of [ids.sFuture,ids.sExpired,ids.sStopped])await expect(get('PURCHASER',selected(p1,sid)),404);
    for(const mid of [ids.mFuture,ids.mExpired,ids.mStopped])await expect(get('PURCHASER',actualM(p1,ids.s1,mid)),404);
    const projectChanges=[[ids.sFuture,{validFrom:'2000-01-01'}],[ids.sExpired,{validUntilExclusive:null}],[ids.sStopped,{status:'ACTIVE'}]],channelChanges=[[ids.mFuture,{validFrom:'2000-01-01'}],[ids.mExpired,{validUntilExclusive:null}],[ids.mStopped,{status:'ACTIVE'}]];
    const prior=[];for(const [sid,patch] of projectChanges){const r=ok(await get('OWNER',projectLinks(p1,sid),'MINI',two)).item;prior.push([projectLinks(p1,sid),r.linkVersion,patch]);}
    for(const [mid,patch] of channelChanges){const r=ok(await get('OWNER',channels(ids.s1,mid),'WEB',two)).item;prior.push([channels(ids.s1,mid),r.channelVersion,patch]);}
    assert.deepEqual(await counts(db),pre);
    for(const [path,v,patch] of prior){const fixed=ok(await act('PATCH',path,{expectedVersion:v,...patch}));assert.equal(fixed.version,'2');await expect(act('PATCH',path,{expectedVersion:v,status:'INACTIVE'}),409);}
    for(const [sid] of projectChanges)assert.equal(ok(await get('PURCHASER',selected(p1,sid))).item.linkVersion,'2');
    for(const [mid] of channelChanges)assert.equal(ok(await get('PURCHASER',actualM(p1,ids.s1,mid))).item.channelVersion,'2');
    // Actual manufacturer may be halted without changing relationship history or pretending compliance.
    const m=ok(await get('OWNER',manufacturers+'/'+ids.m1)).item,stopM=ok(await act('PATCH',manufacturers+'/'+ids.m1,{expectedVersion:m.version,status:'INACTIVE'}));
    await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m1)),404);await expect(get('PURCHASER',actualM(p1,ids.s2,ids.m1)),404);
    const hist=ok(await get('OWNER',channels(ids.s1,ids.m1),'MINI',two)).item;assert.equal(hist.status,'INACTIVE');assert.equal(hist.channelStatus,'ACTIVE');
    await expect(act('PATCH',channels(ids.s1,ids.m1),{expectedVersion:hist.channelVersion,validFrom:'2000-02-01'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET valid_from='2000-02-01',version=version+1 WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1}`)));
    await expect(act('POST',channels(ids.sNoChannel),channel(ids.m1,{status:'INACTIVE'})),422);
    const stopped=ok(await act('PATCH',channels(ids.s1,ids.m1),{expectedVersion:hist.channelVersion,status:'INACTIVE'}));await expect(act('PATCH',channels(ids.s1,ids.m1),{expectedVersion:stopped.version,status:'ACTIVE'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET status='ACTIVE',version=version+1 WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1}`)));
    ok(await act('PATCH',manufacturers+'/'+ids.m1,{expectedVersion:stopM.version,status:'ACTIVE'}));const live=ok(await get('OWNER',channels(ids.s1,ids.m1),'MINI',two)).item;assert.equal(live.channelStatus,'INACTIVE');assert.equal(live.channelVersion,stopped.version);await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m1)),404);
    ok(await act('PATCH',channels(ids.s1,ids.m1),{expectedVersion:live.channelVersion,status:'ACTIVE'},randomUUID(),'MINI'));assert.equal(ok(await get('PURCHASER',actualM(p1,ids.s1,ids.m1))).item.manufacturerId,ids.m1);
    // Stopping supplier leaves both historical relation sets; both require active parents to restore.
    const s=ok(await get('OWNER',suppliers+'/'+ids.s1)).item,stopS=ok(await act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:s.version,status:'INACTIVE'}));
    await expect(get('PURCHASER',selected(p1,ids.s1)),404);await expect(get('PURCHASER',actualM(p1,ids.s1)),404);
    const histS=ok(await get('OWNER',projectLinks(p1,ids.s1),'MINI',two)).item,histC=ok(await get('OWNER',channels(ids.s1,ids.m2),'WEB',two)).item;
    assert.equal(histS.status,'INACTIVE');assert.equal(histS.linkStatus,'ACTIVE');assert.equal(histC.channelStatus,'ACTIVE');
    await expect(act('PATCH',projectLinks(p1,ids.s1),{expectedVersion:histS.linkVersion,validFrom:'2000-02-01'}),422);await expect(act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:histC.channelVersion,validFrom:'2000-02-01'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO project_supplier(org_id,project_id,supplier_id,status,valid_from,version) VALUES(${org},${p2},${ids.s1},'INACTIVE','2000-01-01',1)`)));
    const a=ok(await act('PATCH',projectLinks(p1,ids.s1),{expectedVersion:histS.linkVersion,status:'INACTIVE'})),b=ok(await act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:histC.channelVersion,status:'INACTIVE'}));
    await expect(act('PATCH',projectLinks(p1,ids.s1),{expectedVersion:a.version,status:'ACTIVE'}),422);await expect(act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:b.version,status:'ACTIVE'}),422);
    ok(await act('PATCH',suppliers+'/'+ids.s1,{expectedVersion:stopS.version,status:'ACTIVE'}));
    const ps=ok(await get('OWNER',projectLinks(p1,ids.s1),'MINI',two)).item,cs=ok(await get('OWNER',channels(ids.s1,ids.m2),'MINI',two)).item;
    assert.equal(ps.linkStatus,'INACTIVE');assert.equal(cs.channelStatus,'INACTIVE');await expect(get('PURCHASER',selected(p1,ids.s1)),404);
    ok(await act('PATCH',projectLinks(p1,ids.s1),{expectedVersion:ps.linkVersion,status:'ACTIVE'},randomUUID(),'MINI'));await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m2)),404);
    ok(await act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:cs.channelVersion,status:'ACTIVE'},randomUUID(),'MINI'));assert.equal(ok(await get('PURCHASER',actualM(p1,ids.s1,ids.m2))).item.id,ids.m2);
    // Parent project disabled: visible only in dedicated owner maintenance and explicit link stop.
    ok(await act('PATCH',projects+'/'+p2,{expectedVersion:'1',status:'INACTIVE'}));await expect(get('OWNER',selected(p2,ids.s2)),404);
    const p=ok(await get('OWNER',projectLinks(p2,ids.s2),'MINI',two)).item;await expect(act('PATCH',projectLinks(p2,ids.s2),{expectedVersion:p.linkVersion,validFrom:'2000-02-01'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_supplier SET valid_from='2000-02-01',version=version+1 WHERE org_id=${org} AND project_id=${p2} AND supplier_id=${ids.s2}`)));
    ok(await act('PATCH',projectLinks(p2,ids.s2),{expectedVersion:p.linkVersion,status:'INACTIVE'}));ok(await act('PATCH',projects+'/'+p2,{expectedVersion:'2',status:'ACTIVE'}));
    const pLive=ok(await get('OWNER',projectLinks(p2,ids.s2),'WEB',two)).item;ok(await act('PATCH',projectLinks(p2,ids.s2),{expectedVersion:pLive.linkVersion,status:'ACTIVE'}));assert.equal(ok(await get('OWNER',selected(p2,ids.s2))).item.id,ids.s2);
  });
  await t.test('[示例] independent handles: concurrent canonical and channel CAS one winner, same-key replay across clients, proper Origin/CSRF/Mini',async()=>{
    const m=ok(await get('OWNER',manufacturers+'/'+ids.m2)).item,pre=await counts(db),outputs=await Promise.all([act('PATCH',manufacturers+'/'+ids.m2,{expectedVersion:m.version,name:'[示例] 并发甲'},randomUUID(),'WEB',one),act('PATCH',manufacturers+'/'+ids.m2,{expectedVersion:m.version,name:'[示例] 并发乙'},randomUUID(),'MINI',two)]);assert.deepEqual(outputs.map(r=>r.status).sort(),[200,409]);assert.equal((await counts(db))[4]-pre[4],1n);
    const current=ok(await get('OWNER',channels(ids.s1,ids.m2))).item,before=await counts(db),r=await Promise.all([act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:current.channelVersion,validFrom:'2000-02-01'},randomUUID(),'WEB',one),act('PATCH',channels(ids.s1,ids.m2),{expectedVersion:current.channelVersion,validFrom:'2000-03-01'},randomUUID(),'MINI',two)]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);assert.equal((await counts(db))[4]-before[4],1n);
    const b=channel(ids.m2),key=randomUUID(),countsBefore=await counts(db),same=await Promise.all([act('POST',channels(ids.s2),b,key,'WEB',one),act('POST',channels(ids.s2),b,key,'MINI',two)]);assert(same.every(r=>r.status===200));assert.equal(same.filter(r=>r.data.replayed).length,1);assert.equal(same[0].data.supplierId,ids.s2);assert.equal(same[0].data.manufacturerId,ids.m2);assert.deepEqual((await counts(db)).map((v,i)=>v-countsBefore[i]),[0n,0n,0n,1n,1n,1n]);
    await expect(act('POST',channels(ids.s2),{...b,status:'INACTIVE'},key),409);await expect(act('POST',channels(ids.s1),b,key),409);
    await expect(http(one,'POST',suppliers,{...headers('OWNER','WEB',false),'idempotency-key':randomUUID()},party('EX_DENIED')),403);
    await expect(http(one,'POST',suppliers,{...headers('OWNER','WEB',true),'x-csrf-token':'bad','idempotency-key':randomUUID()},party('EX_DENIED')),403);
    await expect(http(one,'POST',suppliers,{...headers('OWNER','MINI'),...headers('OWNER','WEB',true),'idempotency-key':randomUUID()},party('EX_DENIED')),401);
    await expect(http(one,'POST',suppliers,headers('OWNER','MINI'),party('EX_DENIED')),400);
    await expect(http(one,'POST',suppliers,{...headers('OWNER','MINI'),'idempotency-key':randomUUID(),'content-type':'text/plain'},party('EX_DENIED')),415);
    await expect(act('PATCH',manufacturers+'/'+ids.m1,{expectedVersion:'1\n',status:'ACTIVE'}),400);
  });
  await t.test('[示例] direct DB rejects illegal C0/DEL, identity/code/version/date, cross-org parents, inactive parents and replacement; valid Chinese no merging',async()=>{
    const pre=await counts(db),reject=work=>assert.rejects(db.transaction(work));
    async function rawParty(tx,k,pid,c,name,o=org,v=1,s='ACTIVE'){
      if(k==='supplier')await tx.execute(sql`INSERT INTO supplier(id,org_id,code,name,status,version) VALUES(${pid},${o},${c},${name},${s},${v})`);
      else await tx.execute(sql`INSERT INTO manufacturer(id,org_id,code,name,status,version) VALUES(${pid},${o},${c},${name},${s},${v})`);
    }
    for(const k of ['supplier','manufacturer']){
      const pid=k==='supplier'?ids.s1:ids.m1;await reject(tx=>rawParty(tx,k,randomUUID(),'EX_CODE','[示例] 重复'));await reject(tx=>rawParty(tx,k,randomUUID(),'EX_BAD_VER','[示例] 名称',org,2));
      for(const c of [...Array.from({length:32},(_,i)=>i),127]){const bad='A'+String.fromCharCode(c)+'B';await reject(tx=>rawParty(tx,k,randomUUID(),'EX_CONTROL',bad));await reject(tx=>k==='supplier'?tx.execute(sql`UPDATE supplier SET name=${bad},version=version+1 WHERE id=${pid}`):tx.execute(sql`UPDATE manufacturer SET name=${bad},version=version+1 WHERE id=${pid}`));}
      await reject(tx=>k==='supplier'?tx.execute(sql`UPDATE supplier SET code='EX_CHANGED',version=version+1 WHERE id=${pid}`):tx.execute(sql`UPDATE manufacturer SET code='EX_CHANGED',version=version+1 WHERE id=${pid}`));
      await reject(tx=>k==='supplier'?tx.execute(sql`UPDATE supplier SET name='[示例] 非CAS',version=version+2 WHERE id=${pid}`):tx.execute(sql`UPDATE manufacturer SET name='[示例] 非CAS',version=version+2 WHERE id=${pid}`));
      await reject(tx=>k==='supplier'?tx.execute(sql`DELETE FROM supplier WHERE id=${pid}`):tx.execute(sql`DELETE FROM manufacturer WHERE id=${pid}`));
    }
    const projectInsert=(tx,pid,sid,from='2000-01-01',end=null,v=1)=>tx.execute(sql`INSERT INTO project_supplier(org_id,project_id,supplier_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${pid},${sid},'INACTIVE',${from},${end},${v})`);
    const channelInsert=(tx,sid,mid,from='2000-01-01',end=null,v=1)=>tx.execute(sql`INSERT INTO supplier_manufacturer(org_id,supplier_id,manufacturer_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${sid},${mid},'INACTIVE',${from},${end},${v})`);
    for(const [p,s] of [[overhead,ids.s1],[unconfigured,ids.s1],[foreignP,ids.s1],[p2,ids.sf],[p2,ids.sDisabled],[p1,ids.s1]])await reject(tx=>projectInsert(tx,p,s));
    for(const [s,m] of [[ids.sf,ids.m1],[ids.s1,ids.mf],[ids.sDisabled,ids.m1],[ids.sNoChannel,ids.mDisabled],[ids.s1,ids.m1]])await reject(tx=>channelInsert(tx,s,m));
    await reject(tx=>projectInsert(tx,p2,ids.sUnbound,'2026-02-30'));await reject(tx=>projectInsert(tx,p2,ids.sUnbound,'2001-01-01','2000-01-01'));await reject(tx=>projectInsert(tx,p2,ids.sUnbound,'2000-01-01',null,2));
    await reject(tx=>channelInsert(tx,ids.sNoChannel,ids.m1,'2026-02-30'));await reject(tx=>channelInsert(tx,ids.sNoChannel,ids.m1,'2001-01-01','2000-01-01'));await reject(tx=>channelInsert(tx,ids.sNoChannel,ids.m1,'2000-01-01',null,2));
    await reject(tx=>tx.execute(sql`UPDATE project_supplier SET supplier_id=${ids.sUnbound},version=version+1 WHERE org_id=${org} AND project_id=${p1} AND supplier_id=${ids.s1}`));
    await reject(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET manufacturer_id=${ids.mNoChannel},version=version+1 WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1}`));
    await reject(tx=>tx.execute(sql`DELETE FROM project_supplier WHERE org_id=${org} AND project_id=${p1} AND supplier_id=${ids.s1}`));await reject(tx=>tx.execute(sql`DELETE FROM supplier_manufacturer WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1}`));
    if(db.dialect==='sqlite'){
      for(const statement of [sql`INSERT OR REPLACE INTO supplier SELECT * FROM supplier WHERE id=${ids.s1}`,sql`INSERT OR REPLACE INTO manufacturer SELECT * FROM manufacturer WHERE id=${ids.m1}`,sql`INSERT OR REPLACE INTO project_supplier SELECT * FROM project_supplier WHERE org_id=${org} AND project_id=${p1} AND supplier_id=${ids.s1}`,sql`INSERT OR REPLACE INTO supplier_manufacturer SELECT * FROM supplier_manufacturer WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1}`,sql`INSERT OR REPLACE INTO party_master_audit_event SELECT * FROM party_master_audit_event LIMIT 1`,sql`INSERT OR REPLACE INTO party_master_command SELECT * FROM party_master_command LIMIT 1`])await reject(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(statement);});
    }else await reject(tx=>tx.execute(sql`INSERT INTO supplier_manufacturer SELECT * FROM supplier_manufacturer WHERE org_id=${org} AND supplier_id=${ids.s1} AND manufacturer_id=${ids.m1} ON CONFLICT(org_id,supplier_id,manufacturer_id) DO UPDATE SET version=excluded.version`));
    await assert.rejects(db.transaction(async tx=>{
      const a=randomUUID(),b=randomUUID();await rawParty(tx,'supplier',a,'EX_POS','[示例] 同名称');await rawParty(tx,'manufacturer',b,'EX_POS','[示例] 同名称');await projectInsert(tx,p1,a);await channelInsert(tx,a,b);assert.equal((await tx.query(sql`SELECT name FROM supplier WHERE id=${a}`))[0].name,'[示例] 同名称');throw new Error('fixture positive rollback');
    }),/fixture positive rollback/);
    assert.deepEqual(await counts(db),pre);
  });
  await t.test('[示例] append-only audit, failed audit rolls back canonical and relationships, existing SKU/customer/ledger unchanged, revocation rejects old sessions and replay',async()=>{
    const before=await counts(db),audits=await db.read(sql`SELECT * FROM party_master_audit_event ORDER BY id`),commands=await db.read(sql`SELECT * FROM party_master_command`);assert.equal(audits.length,commands.length);assert.equal(BigInt(audits.length),before[4]);
    assert(audits.every(x=>Object.keys(x).sort().join(',')===['id','org_id','actor_id','request_id','operation','project_id','supplier_id','manufacturer_id','project_kind','before_version','after_version','before_status','after_status','changed_mask','occurred_ms'].sort().join(',')));
    const serialized=JSON.stringify(audits,(_,v)=>typeof v==='bigint'?String(v):v);assert(!serialized.includes('[示例]')&&!serialized.includes(pw.OWNER)&&!serialized.includes('quality'));
    const a=audits[0],c=commands[0];await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE party_master_audit_event SET changed_mask=1 WHERE id=${a.id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM party_master_audit_event WHERE id=${a.id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE party_master_command SET request_hash=${'a'.repeat(64)} WHERE audit_id=${c.audit_id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM party_master_command WHERE audit_id=${c.audit_id}`)));
    for(const [op,target,b] of [['SUPPLIER_CREATE',{},party('EX_ROLLBACK')],['CHANNEL_LINK_CREATE',{supplierId:ids.sNoChannel},channel(ids.m1)],['PROJECT_LINK_CREATE',{projectId:p2},link(ids.sNoChannel)]]){
      const key=randomUUID();await assert.rejects(db.transaction(async tx=>{const owner=await loadEnabledSubject(tx,org,people.OWNER);await executePartyCommand(tx,owner,op,target,b,key,a.request_id);}));assert.equal((await db.read(sql`SELECT idem_key FROM party_master_command WHERE idem_key=${key}`)).length,0);assert.deepEqual(await counts(db),before);
    }
    // Old SKU and customer snapshots, master commands, and complete journal tables have no changes.
    // Project profile p2 owner stop/restore above is a separate known ordinary master command; not part of this snapshot comparison.
    const after=await historical(db);for(const i of [0,1,2,3,4,5,6,7,8,11,12,13,14,15,16])assert.deepEqual(after[i],old[i]);
    // Two project-profile writes use existing 00400 master audit, and nothing else writes there.
    assert.equal(after[9].length-old[9].length,2);assert.equal(after[10].length-old[10].length,2);
    await db.transaction(tx=>tx.execute(sql`DELETE FROM project_member WHERE org_id=${org} AND user_id=${people.PURCHASER} AND project_id=${p1} AND role_code='PURCHASER'`));
    for(const ch of ['WEB','MINI']){await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m1),ch),401);await signIn('PURCHASER',ch);await expect(get('PURCHASER',actualM(p1,ids.s1,ids.m1),ch),404);assert.equal(ok(await get('PURCHASER',actualM(pool,ids.s1,ids.m1),ch)).item.manufacturerId,ids.m1);}
    await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${org} AND user_id=${people.OWNER} AND role_code='OWNER'`));await expect(act('POST',suppliers,party('EX_CODE',{name:'[示例] 同一法人名称'}),seedKey),401);await signIn('OWNER','MINI');await expect(act('POST',suppliers,party('EX_CODE',{name:'[示例] 同一法人名称'}),seedKey,'MINI'),403);assert.deepEqual(await counts(db),before);
  });
}

export async function runPartyUpgrade(t,fixture){
  const {db}=fixture,org=randomUUID(),pid=randomUUID(),noRole=randomUUID(),people=Object.fromEntries(ROLE_CODES.map(r=>[r,randomUUID()])),pw=Object.fromEntries(ROLE_CODES.map(r=>[r,fresh()]));let ep;
  t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
  const previous=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(previous.length,5);assert.equal(previous[4].migration_name,'20261230000500_core_sku_unit');
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EX_PARTY_UPGRADE')`);await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${pid},${org},'EX_OLD_PROJECT')`);
    await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES(${org},${pid},'[示例] 旧项目','BUSINESS','ACTIVE','2000-01-01',NULL,1)`);
    await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${noRole},${org},'example_no_role',1)`);
    for(const r of ROLE_CODES){const u=people[r];await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${u},${org},${'example_'+r.toLowerCase()},1)`);await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${u},${r})`);if(r!=='OWNER')await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${u},${r},${pid})`);}
  });
  const sku=await seedOld(db,org,pid,people.OWNER,people.PURCHASER,people.FINANCE),old=await historical(db),oldProject=await db.read(sql`SELECT * FROM project_profile`);assert.equal(old[0].length,1);assert.equal(old[11].length,1);assert.equal(old[12].length,2);assert.equal(old[13].length,2);assert.equal(old[14].length,1);
  for(const r of ROLE_CODES)await setFixturePassword(db,CONFIRM,org,people[r],pw[r]);
  const clock=Date.now(),svc=AuthSessions.fixture(db,CONFIRM,randomBytes(32),()=>clock),tokens=[],versions={};
  for(const r of ROLE_CODES){versions[r]=(await db.transaction(tx=>loadEnabledSubject(tx,org,people[r]))).authVersion;for(const ch of ['WEB','MINI']){const l=await svc.login(ch,{orgCode:'EX_PARTY_UPGRADE',login:'example_'+r.toLowerCase(),password:pw[r]},{requestId:randomUUID(),ip:'127.0.0.1'});assert.equal(l.kind,'ok');assert.equal((await svc.identity(ch,l.token)).userId,people[r]);tokens.push({r,ch,token:l.token,csrf:l.csrf});}}
  const noRoleBefore=(await db.transaction(tx=>loadEnabledSubject(tx,org,noRole))).authVersion;
  await fixture.migrate();const next=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(next.length,6);assert.equal(next[5].migration_name,'20261230000600_core_supplier_manufacturer');assert.deepEqual(next.slice(0,5),previous);
  for(const r of ROLE_CODES){const sub=await db.transaction(tx=>loadEnabledSubject(tx,org,people[r]));assert.equal(sub.authVersion,versions[r]+(r==='OWNER'?1n:0n));assert.equal(Boolean(await db.transaction(tx=>authorize(tx,sub,{orgId:org,action:'master.party.maintain'}))),r==='OWNER');}
  assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,org,noRole))).authVersion,noRoleBefore);
  for(const {r,ch,token} of tokens){if(r==='OWNER')await assert.rejects(svc.identity(ch,token),e=>e.statusCode===401);else assert.equal((await svc.identity(ch,token)).userId,people[r]);}
  ep=await server(svc);const path=projects+'/'+pid+'/skus/'+sku.skuId+'/units/'+sku.unitId+'/conversion?qtyE3=2500&expectedUnitVersion=1';
  for(const {r,ch,token,csrf} of tokens.filter(x=>x.r==='OWNER'||x.r==='PURCHASER')){
    const h=ch==='WEB'?{cookie:'__Host-xph_session='+token+'; __Host-xph_csrf='+csrf}:{authorization:'Bearer '+token};
    if(r==='OWNER')await expect(http(ep,'GET',path,h),401);else{assert.equal(ok(await http(ep,'GET',path,h)).baseQtyE3,'30000');await expect(http(ep,'GET',suppliers,h),403);}
  }
  for(const ch of ['WEB','MINI']){
    const response=await http(ep,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:ep.origin}:{},{orgCode:'EX_PARTY_UPGRADE',login:'example_owner',password:pw.OWNER}),out=ok(response),h=ch==='WEB'?{cookie:cookies(response.response).cookie}:{authorization:'Bearer '+out.accessToken};
    assert.equal(ok(await http(ep,'GET',path,h)).baseQtyE3,'30000');assert.equal(ok(await http(ep,'GET',suppliers,h)).total,'0');
  }
  assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n,0n]);await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),next);assert.deepEqual(await db.read(sql`SELECT * FROM project_profile`),oldProject);assert.deepEqual(await historical(db),old);
}
