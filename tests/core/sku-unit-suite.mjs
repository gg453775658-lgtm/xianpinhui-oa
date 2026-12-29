import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { buildApp } from '../../apps/api/dist/app.js';
import { AuthSessions,ROLE_CODES,authorize,loadEnabledSubject,sql,fieldBigInt,recordFoundationPosting,executeSkuCommand,listOwnedSkuLinks,readOwnedSkuLink } from '../../packages/db/dist/index.js';
import { setFixturePassword } from '../../packages/db/dist/fixture.js';

const CONFIRM='ISOLATED_TEST_ONLY',master='/api/v1/core/master',skus=master+'/skus',projects=master+'/projects';
const active={status:'ACTIVE',validFrom:'2000-01-01',validUntilExclusive:null};
const qtyMax='9223372036854775807';
const freshPassword=()=>randomBytes(24).toString('base64url');
const skuBody=(code,more={})=>({code,name:'[示例] 米粉 '+code,spec:'[示例] 包装规格',status:'ACTIVE',baseUnitCode:'KG',baseUnitName:'千克',baseUnitEffectiveFrom:'2000-01-01',...more});
const unitBody=(code,numerator='12',denominator='1',overrides={})=>({code,name:'[示例] '+code,status:'ACTIVE',effectiveFrom:'2000-01-01',numerator,denominator,...overrides});
const linkBody=(skuId,overrides={})=>({skuId,...active,...overrides});
const selection=(pid,sid)=>projects+'/'+pid+'/skus'+(sid?'/'+sid:'');
const links=(pid,sid)=>projects+'/'+pid+'/sku-links'+(sid?'/'+sid:'');
const units=(sid,uid)=>skus+'/'+sid+'/units'+(uid?'/'+uid:'');
const versionPath=(sid,uid,version)=>units(sid,uid)+'/versions'+(version?'/'+version:'');
const conversion=(pid,sid,uid,qty='2500',v='1')=>selection(pid,sid)+'/units/'+uid+'/conversion?qtyE3='+qty+'&expectedUnitVersion='+v;
const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function plusDay(date,count){return new Date(Date.parse(date+'T00:00:00Z')+count*86400000).toISOString().slice(0,10);}
async function appServer(service){
  const server=createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});const port=server.address().port;
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  const origin='http://127.0.0.1:'+port,app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin}});
  try{await app.listen({port,host:'127.0.0.1'});}catch(error){await app.close();throw error;}return {app,origin};
}
async function count(db,statement){return fieldBigInt((await db.read(statement))[0].n);}
async function counts(db){return Promise.all([sql`SELECT COUNT(*) AS n FROM sku`,sql`SELECT COUNT(*) AS n FROM sku_unit`,sql`SELECT COUNT(*) AS n FROM sku_unit_version`,sql`SELECT COUNT(*) AS n FROM project_sku`,sql`SELECT COUNT(*) AS n FROM sku_master_audit_event`,sql`SELECT COUNT(*) AS n FROM sku_master_command`].map(q=>count(db,q)));}
async function ledger(db){return Promise.all([sql`SELECT * FROM posting_event ORDER BY id`,sql`SELECT * FROM journal_event ORDER BY posting_id`,sql`SELECT * FROM journal_line ORDER BY id`,sql`SELECT * FROM idempotency ORDER BY posting_id`,sql`SELECT * FROM outbox ORDER BY posting_id`,sql`SELECT * FROM doc_header ORDER BY id`,sql`SELECT * FROM doc_line ORDER BY id`].map(q=>db.read(q)));}
async function seedPosting(db,org,project,maker,approver,actor){
  const header=randomUUID(),line=randomUUID();
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${header},${org},${project},'TEST',${'EXAMPLE_HIST_'+randomUUID()},'APPROVED',1,${maker},${approver})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${org},${project},${header},1)`);
  });
  await recordFoundationPosting(db,{orgId:org,projectId:project,sourceLineId:line,actorId:actor,eventKind:'FOUNDATION_TEST',occurrence:randomUUID(),expectedVersion:1,idempotencyKey:randomUUID(),businessDay:'2026-12-30',lines:[{accountCode:'EXAMPLE_D',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'EXAMPLE_C',debitCents:'0',creditCents:'9007199254740993'}]});
}
function sessionCookie(response){
  const lines=response.headers.getSetCookie(),session=lines.find(x=>x.startsWith('__Host-xph_session=')),csrf=lines.find(x=>x.startsWith('__Host-xph_csrf='));assert(session&&csrf&&session.includes('HttpOnly')&&session.includes('Secure')&&session.includes('SameSite=Strict'));
  return {cookie:session.split(';')[0]+'; '+csrf.split(';')[0],csrf:csrf.split(';')[0].slice('__Host-xph_csrf='.length)};
}

export async function runSkuSuite(t,fixture){
  const {db}=fixture,org=randomUUID(),foreignOrg=randomUUID(),p1=randomUUID(),p2=randomUUID(),pool=randomUUID(),overhead=randomUUID(),unconfigured=randomUUID(),foreignP=randomUUID();
  const roles=[...ROLE_CODES,'DUAL_BAD','DUAL_OK','NO_SCOPE','NO_ROLE','FOREIGN'];
  const people=Object.fromEntries(roles.map(r=>[r,randomUUID()])),passwords=Object.fromEntries(roles.map(r=>[r,freshPassword()]));
  const ids={},web={},mini={},rateKey=randomBytes(32),clock=Date.now();let first,second,oldLedger,createKey;
  t.after(async()=>{try{if(first)await first.app.close();if(second)await second.app.close();}finally{await fixture.close();}});
  const company=r=>r==='FOREIGN'?foreignOrg:org,orgCode=r=>r==='FOREIGN'?'EXAMPLE_FOREIGN_SKU':'EXAMPLE_SKU';
  const loginName=r=>'example_sku_'+r.toLowerCase();
  async function request(method,path,headers={},body,endpoint=first){
    const options={method,headers:{...headers}};if(body!==undefined){options.headers['content-type']??='application/json';options.body=JSON.stringify(body);}
    const response=await fetch(endpoint.origin+path,options),data=await response.json();assert.equal(response.headers.get('x-request-id'),data.requestId);assert.equal(response.headers.get('cache-control'),'no-store');return {status:response.status,data,response};
  }
  const h=(r,ch,writing,endpoint=first)=>ch==='WEB'?{cookie:web[r].cookie,...(writing?{origin:endpoint.origin,'x-csrf-token':web[r].csrf}:{})}:{authorization:'Bearer '+mini[r]};
  const get=(r,p,ch='WEB',ep=first)=>request('GET',p,h(r,ch,false,ep),undefined,ep);
  const write=(r,m,p,b,k=randomUUID(),ch='WEB',ep=first)=>request(m,p,{...h(r,ch,true,ep),'idempotency-key':k},b,ep);
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
  const expect=async(p,status)=>{const r=await p;assert.equal(r.status,status,JSON.stringify(r.data));return r.data;};
  const act=(m,p,b,k=randomUUID(),ch='WEB',e=first)=>write('OWNER',m,p,b,k,ch,e);
  const tomorrow=plusDay(day(),1),dayAfter=plusDay(day(),2);
  async function login(r,ch){const result=await request('POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:first.origin}:{},{orgCode:orgCode(r),login:loginName(r),password:passwords[r]});assert.equal(result.status,200);if(ch==='WEB')web[r]=sessionCookie(result.response);else mini[r]=result.data.accessToken;const me=ok(await request('GET','/api/v1/auth/'+ch.toLowerCase()+'/me',h(r,ch,false)));assert.equal(me.orgId,company(r));assert.equal(me.userId,people[r]);}

  await t.test('[示例] actual 00500 fresh schema, exact two actions, no seed; six separately authenticated Web/Mini roles in two organizations',async()=>{
    assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n,0n]);
    assert.equal((await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`)).at(-1).migration_name,'20261230000500_core_sku_unit');
    const actions=await db.read(sql`SELECT role_code,permission_code FROM role_permission WHERE permission_code IN ('master.sku.read','master.sku.maintain') ORDER BY role_code,permission_code`);assert.equal(actions.length,7);
    assert.deepEqual(actions.filter(r=>r.permission_code==='master.sku.read').map(r=>r.role_code).sort(),[...ROLE_CODES].sort());assert.equal(actions.find(r=>r.permission_code==='master.sku.maintain').role_code,'OWNER');
    await db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EXAMPLE_SKU'),(${foreignOrg},'EXAMPLE_FOREIGN_SKU')`);
      for(const [pid,o,c,k] of [[p1,org,'EX_P1','BUSINESS'],[p2,org,'EX_P2','BUSINESS'],[pool,org,'EX_POOL','COMMON_POOL'],[overhead,org,'EX_OVERHEAD','OVERHEAD'],[unconfigured,org,'EX_OLD',null],[foreignP,foreignOrg,'EX_P1','BUSINESS']]){
        await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${pid},${o},${c})`);
        if(k)await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES(${o},${pid},${'[示例] '+c},${k},'ACTIVE','2000-01-01',NULL,1)`);
      }
      for(const r of roles){const o=company(r),u=people[r];await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${u},${o},${loginName(r)},1)`);
        const codes=r==='FOREIGN'?['OWNER']:r==='DUAL_BAD'||r==='DUAL_OK'?['ADMIN','SALESPERSON']:r==='NO_SCOPE'?['WAREHOUSE']:r==='NO_ROLE'?[]:[r];
        for(const c of codes){await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${u},${c})`);
          if(c==='OWNER'||r==='NO_SCOPE')continue;
          const assigned=r==='DUAL_BAD'?(c==='SALESPERSON'?[pool]:[p2]):r==='DUAL_OK'?(c==='SALESPERSON'?[p1]:[pool]):[p1,pool];
          for(const pid of assigned)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${u},${c},${pid})`);
        }
      }
      const customer=randomUUID();await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${org},'EX_CUSTOMER','[示例] 已有客户','ACTIVE',1)`);
      await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${p1},${customer},'ACTIVE','2000-01-01',NULL,1)`);
    });
    await seedPosting(db,org,p1,people.SALESPERSON,people.OWNER,people.FINANCE);oldLedger=await ledger(db);assert.equal(oldLedger[0].length,1);
    for(const r of roles)await setFixturePassword(db,CONFIRM,company(r),people[r],passwords[r]);
    const defaultApp=buildApp();try{assert.equal((await defaultApp.inject({method:'GET',url:skus})).statusCode,404);}finally{await defaultApp.close();}
    first=await appServer(AuthSessions.fixture(db,CONFIRM,rateKey,()=>clock));second=await appServer(AuthSessions.fixture(fixture.fork(),CONFIRM,rateKey,()=>clock));
    for(const r of roles)for(const ch of ['WEB','MINI'])await login(r,ch);
    assert.equal(ok(await get('OWNER',skus)).total,'0');assert.equal((await get('NO_ROLE',skus)).status,403);
  });

  await t.test('[示例] owner SKU and atomic base identity/version, company uniqueness, exact response replay, CAS and field whitelist',async()=>{
    createKey=randomUUID();const original=skuBody('EX_RICE'),made=ok(await act('POST',skus,original,createKey));ids.rice=made.skuId;ids.base=made.unitId;
    assert.equal(made.id,ids.rice);assert.equal(made.version,'1');assert.equal(made.versionType,'SKU');assert.equal(made.replayed,false);
    assert.equal((await db.read(sql`SELECT base_unit_id FROM sku WHERE id=${ids.rice}`))[0].base_unit_id,ids.base);
    const before=await counts(db),replay=ok(await act('POST',skus,{...original},createKey,'MINI',second));assert.equal(replay.replayed,true);assert.equal(replay.skuId,ids.rice);assert.equal(replay.unitId,ids.base);assert.deepEqual(await counts(db),before);
    await expect(act('POST',skus,{...original,spec:'[示例] 不同'},createKey),409);
    await expect(act('POST',skus,original),409);
    await expect(act('POST',skus,{...skuBody('EX_BAD'),orgId:foreignOrg}),400);
    await expect(act('POST',skus,skuBody('EX_BAD',{name:'控制\u0001'})),400);
    await expect(act('POST',skus,skuBody('EX_BAD',{spec:'控制\u007f'})),400);
    await expect(act('POST',skus,skuBody('EX_BAD',{baseUnitEffectiveFrom:'2026-02-30'})),422);
    ids.second=ok(await act('POST',skus,skuBody('EX_SECOND'))).id;
    ids.future=ok(await act('POST',skus,skuBody('EX_FUTURE',{baseUnitEffectiveFrom:tomorrow}))).id;
    ids.inactive=ok(await act('POST',skus,skuBody('EX_STOP',{status:'INACTIVE'}))).id;
    ids.foreign=ok(await write('FOREIGN','POST',skus,skuBody('EX_RICE'),randomUUID(),'MINI',second)).id;
    ids.expired=ok(await act('POST',skus,skuBody('EX_EXPIRE'))).id;
    ids.planned=ok(await act('POST',skus,skuBody('EX_PLAN'))).id;
    const owned=ok(await get('OWNER',skus+'?limit=1'));assert.equal(owned.total,'6');assert.equal(owned.items.length,1);
    const next=ok(await get('OWNER',skus+'?limit=200&after='+owned.items[0].id,'MINI'));assert.equal(next.total,'6');assert.equal(next.items.length,5);assert(!next.items.some(x=>x.id===ids.foreign));
    assert.equal(ok(await get('OWNER',skus+'/'+ids.inactive)).item.status,'INACTIVE');await expect(get('OWNER',skus+'/'+ids.foreign),404);await expect(get('FOREIGN',skus+'/'+ids.rice),404);
    await expect(get('OWNER',skus+'?limit=201'),400);await expect(get('OWNER',skus+'/'+ids.rice+'?price=1'),400);
    for(const r of ROLE_CODES.filter(x=>x!=='OWNER'))for(const ch of ['WEB','MINI']){await expect(get(r,skus,ch),403);await expect(write(r,'POST',skus,skuBody('EX_DENIED'),randomUUID(),ch),403);}
    const patch=ok(await act('PATCH',skus+'/'+ids.rice,{expectedVersion:'1',name:'[示例] 细米粉',spec:'规格改'}));assert.equal(patch.version,'2');
    await expect(act('PATCH',skus+'/'+ids.rice,{expectedVersion:'1',name:'旧'}),409);await expect(act('PATCH',skus+'/'+ids.rice,{expectedVersion:'2',name:'[示例] 细米粉'}),422);await expect(act('PATCH',skus+'/'+ids.rice,{expectedVersion:'2',baseUnitCode:'G'}),400);
    assert.equal(ok(await act('POST',skus,original,createKey,'MINI')).version,'1');
    const base=ok(await get('OWNER',units(ids.rice,ids.base))).item;assert.equal(base.isBaseUnit,true);assert.equal(base.unitVersion,'1');assert.equal(base.identityVersion,'1');assert.equal(base.numerator,'1');assert.equal(base.denominator,'1');
    assert.deepEqual(Object.keys(base).sort(),['id','orgId','skuId','unitId','code','name','status','identityVersion','isBaseUnit','baseUnitId','baseUnitVersion','unitVersion','effectiveFrom','numerator','denominator'].sort());
  });
  await t.test('[示例] alternative immutable unit identities, reduced exact ratios and first versions; no base edits or cross-SKU',async()=>{
    for(const [name,b] of [['box',unitBody('BOX')],['third',unitBody('THIRD','1','3')],['large',unitBody('LARGE',qtyMax,'1')],['twoThird',unitBody('TWOTHIRD','2','3')],['futureUnit',unitBody('PLAN','2','1',{effectiveFrom:tomorrow})],['stopUnit',unitBody('STOP','4','1',{status:'INACTIVE'})]]){
      const r=ok(await act('POST',units(ids.rice),b,randomUUID(),'MINI'));ids[name]=r.unitId;assert.equal(r.versionType,'UNIT_IDENTITY');assert.equal(r.version,'1');
    }
    await expect(act('POST',units(ids.rice),unitBody('BOX')),409);
    for(const b of [unitBody('BAD','2','4'),unitBody('BAD','0','1'),unitBody('BAD','1','0'),unitBody('BAD','9223372036854775808','1'),unitBody('BAD','1','9223372036854775808'),unitBody('BAD','1','1',{effectiveFrom:'2026-02-30'})])await expect(act('POST',units(ids.rice),b),422);
    await expect(act('POST',units(ids.future),unitBody('BAD')),422);
    await expect(act('POST',units(ids.rice),unitBody('BAD','1','1',{name:'a\u0000'})),400);
    await expect(act('PATCH',units(ids.rice,ids.base),{expectedIdentityVersion:'1',status:'INACTIVE'}),422);
    await expect(act('POST',versionPath(ids.rice,ids.base),{expectedLatestVersion:'1',effectiveFrom:tomorrow,numerator:'2',denominator:'1'}),422);
    await expect(act('PATCH',units(ids.rice,ids.box),{expectedIdentityVersion:'1',name:'换名字',status:'INACTIVE'}),400);
    await expect(act('PATCH',units(ids.rice,ids.box),{expectedIdentityVersion:'1',status:'ACTIVE'}),422);
    await expect(get('OWNER',units(ids.second,ids.box)),404);await expect(get('FOREIGN',units(ids.rice,ids.box)),404);
    const u=ok(await get('OWNER',units(ids.rice)+'?limit=200')).items;assert.equal(u.length,7);assert(u.some(x=>x.status==='INACTIVE'));assert(u.some(x=>x.effectiveFrom===tomorrow));
    const b=ok(await get('OWNER',versionPath(ids.rice,ids.box,'1'))).item;assert.deepEqual(Object.keys(b).sort(),['orgId','skuId','unitId','unitVersion','effectiveFrom','numerator','denominator'].sort());assert.equal(b.numerator,'12');
    assert.equal(ok(await get('OWNER',versionPath(ids.rice,ids.box)+'?limit=1&afterVersion=1')).total,'1');
    await expect(get('OWNER',versionPath(ids.rice,ids.box,'2')),404);await expect(get('OWNER',versionPath(ids.rice,ids.box)+'?after='+ids.box),400);
  });
  await t.test('[示例] explicit scoped project SKU links, six roles on both channels, no role borrowing for COMMON_POOL',async()=>{
    for(const [pid,sid,b] of [[p1,ids.rice,{}],[p1,ids.second,{}],[p1,ids.future,{}],[p1,ids.expired,{validUntilExclusive:'2001-01-01'}],[p1,ids.planned,{validFrom:tomorrow}],[p2,ids.second,{}],[pool,ids.rice,{}]])ok(await act('POST',links(pid),linkBody(sid,b)));
    ok(await write('FOREIGN','POST',links(foreignP),linkBody(ids.foreign),randomUUID(),'MINI'));
    await expect(act('POST',links(p1),linkBody(ids.rice)),409);await expect(act('POST',links(p1),linkBody(ids.foreign)),404);
    await expect(act('POST',links(overhead),linkBody(ids.rice)),404);await expect(act('POST',links(unconfigured),linkBody(ids.rice)),404);await expect(act('POST',links(foreignP),linkBody(ids.rice)),404);
    await expect(act('POST',links(p1),linkBody(ids.inactive,{status:'INACTIVE'})),422);await expect(act('POST',links(p2),linkBody(ids.rice,{validUntilExclusive:'2000-01-01'})),422);
    await expect(write('SALESPERSON','POST',links(p2),linkBody(ids.rice)),403);
    const before=await counts(db),list=selection(p1),detail=selection(p1,ids.rice);
    for(const r of ROLE_CODES)for(const ch of ['WEB','MINI']){
      const a=ok(await get(r,list+'?limit=1',ch)),item=ok(await get(r,detail,ch)).item;assert.equal(a.total,'2');assert.equal(a.items.length,1);assert.equal(item.id,ids.rice);assert.equal(item.projectKind,'BUSINESS');assert.equal(item.linkVersion,'1');
      assert.deepEqual(Object.keys(item).sort(),['id','orgId','projectId','projectKind','skuId','code','name','spec','status','version','baseUnitId','baseUnitVersion','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'].sort());
      assert.equal(ok(await get(r,list+'?limit=1&after='+a.items[0].id,ch)).items.length,1);
      const u=ok(await get(r,detail+'/units',ch));assert.equal(u.total,'5');assert(!u.items.some(x=>x.id===ids.futureUnit||x.id===ids.stopUnit));
      assert.equal(ok(await get(r,conversion(p1,ids.rice,ids.box),ch)).baseQtyE3,'30000');
      if(r!=='OWNER'){await expect(get(r,selection(p2,ids.second),ch),404);await expect(get(r,links(p1),ch),403);}
      for(const sid of [ids.foreign,ids.future,ids.expired,ids.planned,ids.inactive,randomUUID()])await expect(get(r,selection(p1,sid),ch),404);
      const poolPath=selection(pool,ids.rice);
      if(r==='SALESPERSON'){await expect(get(r,poolPath,ch),404);await expect(get(r,poolPath+'/units',ch),404);await expect(get(r,conversion(pool,ids.rice,ids.box),ch),404);}else{assert.equal(ok(await get(r,poolPath,ch)).item.projectKind,'COMMON_POOL');assert.equal(ok(await get(r,conversion(pool,ids.rice,ids.box),ch)).baseQtyE3,'30000');}
    }
    for(const ch of ['WEB','MINI']){
      for(const r of ['DUAL_BAD','NO_SCOPE','NO_ROLE'])await expect(get(r,selection(pool,ids.rice),ch),404);
      assert.equal(ok(await get('DUAL_OK',selection(pool,ids.rice),ch)).item.id,ids.rice);
      assert.equal(ok(await get('DUAL_BAD',selection(p2,ids.second),ch)).item.id,ids.second);
      await expect(get('OWNER',selection(overhead),ch),404);await expect(get('OWNER',selection(unconfigured),ch),404);await expect(get('OWNER',selection(foreignP),ch),404);await expect(get('FOREIGN',selection(p1),ch),404);
      assert.equal(ok(await get('FOREIGN',selection(foreignP,ids.foreign),ch)).item.id,ids.foreign);
    }
    await expect(get('OWNER',detail+'?orgId='+foreignOrg),400);await expect(get('OWNER',list+'?limit=201'),400);assert.deepEqual(await counts(db),before);
    // Independently remove each catalog edge only inside a rollback-isolated fixture transaction.
    for(const missing of ['master.project.maintain','master.sku.maintain'])await assert.rejects(db.transaction(async tx=>{
      if(db.dialect==='sqlite')await tx.execute(sql`DROP TRIGGER guard_role_permission_delete`);else await tx.execute(sql`DROP TRIGGER guard_role_permission_catalog ON role_permission`);
      await tx.execute(sql`DELETE FROM role_permission WHERE role_code='OWNER' AND permission_code=${missing}`);
      const sub=await loadEnabledSubject(tx,org,people.OWNER);assert.equal(await authorize(tx,sub,{orgId:org,action:missing}),null);assert(await authorize(tx,sub,{orgId:org,action:missing==='master.project.maintain'?'master.sku.maintain':'master.project.maintain'}));
      await assert.rejects(listOwnedSkuLinks(tx,sub,p1),e=>e.statusCode===403);await assert.rejects(readOwnedSkuLink(tx,sub,p1,ids.rice),e=>e.statusCode===403);
      await assert.rejects(executeSkuCommand(tx,sub,'LINK_PATCH',{projectId:p1,skuId:ids.rice},{expectedVersion:'1',status:'INACTIVE'},randomUUID(),randomUUID()),e=>e.statusCode===403);throw new Error('fixture rollback edges');
    }),/fixture rollback edges/);
  });
  await t.test('[示例] exact qtyE3 conversion, int64 extremes, no floating point or default 1:1, scoped current version and whitelist',async()=>{
    const exact=ok(await get('SALESPERSON',conversion(p1,ids.rice,ids.box),'MINI'));assert.deepEqual(Object.keys(exact).sort(),['requestId','unitId','unitVersion','baseUnitId','baseUnitVersion','numerator','denominator','qtyE3','baseQtyE3'].sort());assert.equal(exact.baseQtyE3,'30000');assert.equal(exact.qtyE3,'2500');assert.equal(exact.baseUnitId,ids.base);
    assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.base,qtyMax))).baseQtyE3,qtyMax);
    assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.third,'3000'))).baseQtyE3,'1000');
    assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.twoThird,'9223372036854775806'))).baseQtyE3,'6148914691236517204');
    for(const u of [conversion(p1,ids.rice,ids.third,'1000'),conversion(p1,ids.rice,ids.large,'2'),conversion(p1,ids.rice,ids.base,'0'),conversion(p1,ids.rice,ids.base,'9223372036854775808')])await expect(get('OWNER',u),422);
    await expect(get('OWNER',conversion(p1,ids.rice,ids.base,'1.2')),400);await expect(get('OWNER',conversion(p1,ids.rice,ids.base,'1%0A')),400);await expect(get('OWNER',conversion(p1,ids.rice,ids.box,'2500','2')),409);
    await expect(get('OWNER',conversion(p1,ids.rice,ids.box)+'&businessDay='+tomorrow),400);await expect(get('OWNER',conversion(p1,ids.rice,ids.futureUnit)),404);await expect(get('OWNER',conversion(p1,ids.rice,ids.stopUnit)),404);await expect(get('OWNER',conversion(p1,ids.second,ids.box)),404);
  });
  await t.test('[示例] concurrent immutable version append one winner, future plan does not change today, exact next-day boundary and stale version',async st=>{
    const b={expectedLatestVersion:'1',effectiveFrom:tomorrow,numerator:'24',denominator:'1'};
    await expect(act('POST',versionPath(ids.rice,ids.box),{...b,effectiveFrom:day()}),422);
    const before=await counts(db);const results=await Promise.all([act('POST',versionPath(ids.rice,ids.box),b,randomUUID(),'WEB',first),act('POST',versionPath(ids.rice,ids.box),{...b,numerator:'18'},randomUUID(),'MINI',second)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(results.find(r=>r.status===200).data.version,'2');
    const after=await counts(db);assert.equal(after[2]-before[2],1n);assert.equal(after[4]-before[4],1n);assert.equal(after[5]-before[5],1n);
    const latest=ok(await get('OWNER',units(ids.rice,ids.box))).item;assert.equal(latest.unitVersion,'2');assert.equal(latest.effectiveFrom,tomorrow);assert(['24','18'].includes(latest.numerator));
    const current=ok(await get('OWNER',selection(p1,ids.rice)+'/units/'+ids.box)).item;assert.equal(current.unitVersion,'1');assert.equal(current.numerator,'12');assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.box))).baseQtyE3,'30000');
    await expect(get('OWNER',conversion(p1,ids.rice,ids.box,'2500','2')),409);
    await expect(act('POST',versionPath(ids.rice,ids.box),{...b,expectedLatestVersion:'2'}),422);
    await expect(act('POST',versionPath(ids.rice,ids.box),{...b,expectedLatestVersion:'1',effectiveFrom:dayAfter}),409);
    const list=ok(await get('OWNER',versionPath(ids.rice,ids.box)+'?limit=1'));assert.equal(list.total,'2');assert.equal(list.items[0].unitVersion,'1');
    const next=ok(await get('OWNER',versionPath(ids.rice,ids.box)+'?limit=1&afterVersion=1'));assert.equal(next.total,'2');assert.equal(next.items[0].unitVersion,'2');assert.equal(next.items[0].numerator,latest.numerator);
    // Real HTTP requests while only the test process's business Date is fixed to the next local midnight.
    // AuthSessions still uses the explicit fixture clock, never a client supplied date.
    st.mock.timers.enable({apis:['Date'],now:Date.parse(tomorrow+'T00:00:00+08:00')});
    try{
      assert.equal(ok(await get('OWNER',selection(p1,ids.rice)+'/units/'+ids.box)).item.unitVersion,'2');
      await expect(get('OWNER',conversion(p1,ids.rice,ids.box,'2500','1')),409);
      assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.box,'2500','2'))).baseQtyE3,String(2500n*BigInt(latest.numerator)));
      assert.equal(ok(await get('OWNER',selection(p1,ids.rice)+'/units/'+ids.futureUnit)).item.unitVersion,'1');
      assert.equal(ok(await get('OWNER',selection(p1,ids.future))).item.id,ids.future);
    }finally{st.mock.timers.reset();}
    assert.equal(ok(await get('OWNER',versionPath(ids.rice,ids.box,'1'))).item.numerator,'12');
  });
  await t.test('[示例] independent maintenance GET obtains live expired/future/stopped versions and restores by CAS, no weakening ordinary picker',async()=>{
    const pre=await counts(db);const view=ok(await get('OWNER',links(p1)+'?limit=1','MINI',second));assert.equal(view.total,'5');
    for(const sid of [ids.expired,ids.planned])await expect(get('OWNER',selection(p1,sid)),404);
    const expired=ok(await get('OWNER',links(p1,ids.expired),'MINI',second)).item,planned=ok(await get('OWNER',links(p1,ids.planned),'WEB',second)).item;
    assert.equal(expired.linkValidUntilExclusive,'2001-01-01');assert.equal(planned.linkValidFrom,tomorrow);assert.deepEqual(await counts(db),pre);
    ok(await act('PATCH',links(p1,ids.expired),{expectedVersion:expired.linkVersion,validUntilExclusive:null}));ok(await act('PATCH',links(p1,ids.planned),{expectedVersion:planned.linkVersion,validFrom:'2000-01-01'},randomUUID(),'MINI'));
    await expect(act('PATCH',links(p1,ids.expired),{expectedVersion:expired.linkVersion,status:'INACTIVE'}),409);assert.equal(ok(await get('SALESPERSON',selection(p1,ids.expired))).item.linkVersion,'2');
    const oldSku=ok(await get('OWNER',skus+'/'+ids.second)).item;const disabled=ok(await act('PATCH',skus+'/'+ids.second,{expectedVersion:oldSku.version,status:'INACTIVE'}));
    await expect(get('OWNER',selection(p1,ids.second)),404);const historical=ok(await get('OWNER',links(p1,ids.second),'MINI',second)).item;assert.equal(historical.status,'INACTIVE');assert.equal(historical.linkStatus,'ACTIVE');
    await expect(act('PATCH',links(p1,ids.second),{expectedVersion:historical.linkVersion,validFrom:'2000-02-01'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_sku SET valid_from='2000-02-01',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND sku_id=${ids.second}`)));
    const stopped=ok(await act('PATCH',links(p1,ids.second),{expectedVersion:historical.linkVersion,status:'INACTIVE'}));
    await expect(act('PATCH',links(p1,ids.second),{expectedVersion:stopped.version,status:'ACTIVE'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_sku SET status='ACTIVE',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND sku_id=${ids.second}`)));
    ok(await act('PATCH',skus+'/'+ids.second,{expectedVersion:disabled.version,status:'ACTIVE'}));
    const live=ok(await get('OWNER',links(p1,ids.second),'WEB',second)).item;assert.equal(live.linkStatus,'INACTIVE');assert.equal(live.linkVersion,stopped.version);await expect(get('OWNER',selection(p1,ids.second)),404);
    ok(await act('PATCH',links(p1,ids.second),{expectedVersion:live.linkVersion,status:'ACTIVE'},randomUUID(),'MINI'));
    assert.equal(ok(await get('OWNER',selection(p1,ids.second))).item.linkStatus,'ACTIVE');
    const unit=ok(await get('OWNER',units(ids.rice,ids.box))).item;const stoppedUnit=ok(await act('PATCH',units(ids.rice,ids.box),{expectedIdentityVersion:unit.identityVersion,status:'INACTIVE'}));await expect(get('OWNER',conversion(p1,ids.rice,ids.box)),404);assert.equal(ok(await get('OWNER',versionPath(ids.rice,ids.box,'1'))).item.numerator,'12');
    ok(await act('PATCH',units(ids.rice,ids.box),{expectedIdentityVersion:stoppedUnit.version,status:'ACTIVE'}));
    assert.equal(ok(await get('OWNER',conversion(p1,ids.rice,ids.box))).baseQtyE3,'30000');
    // Parent project can be disabled while its link remains for history; new link and ACTIVE date edits fail both layers.
    ok(await act('PATCH',projects+'/'+p2,{expectedVersion:'1',status:'INACTIVE'}));await expect(get('OWNER',selection(p2,ids.second)),404);
    const p2Link=ok(await get('OWNER',links(p2,ids.second),'MINI',second)).item;await expect(act('PATCH',links(p2,ids.second),{expectedVersion:p2Link.linkVersion,validFrom:'2000-02-01'}),422);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO project_sku(org_id,project_id,sku_id,status,valid_from,version) VALUES(${org},${p2},${ids.rice},'INACTIVE','2000-01-01',1)`)));
    ok(await act('PATCH',links(p2,ids.second),{expectedVersion:p2Link.linkVersion,status:'INACTIVE'}));ok(await act('PATCH',projects+'/'+p2,{expectedVersion:'2',status:'ACTIVE'}));
    const restore=ok(await get('OWNER',links(p2,ids.second),'MINI',second)).item;ok(await act('PATCH',links(p2,ids.second),{expectedVersion:restore.linkVersion,status:'ACTIVE'}));
  });
  await t.test('[示例] concurrent SKU CAS, idempotent same-key across separate clients, Web/CSRF/Mini exclusive session',async()=>{
    const current=ok(await get('OWNER',skus+'/'+ids.rice)).item,pre=await counts(db);const results=await Promise.all([act('PATCH',skus+'/'+ids.rice,{expectedVersion:current.version,spec:'[示例] 并发甲'},randomUUID(),'WEB',first),act('PATCH',skus+'/'+ids.rice,{expectedVersion:current.version,spec:'[示例] 并发乙'},randomUUID(),'MINI',second)]);assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);assert.equal((await counts(db))[4]-pre[4],1n);
    const k=randomUUID(),b=skuBody('EX_CONCURRENT'),before=await counts(db);const identical=await Promise.all([act('POST',skus,b,k,'WEB',first),act('POST',skus,b,k,'MINI',second)]);assert(identical.every(r=>r.status===200));assert.equal(identical[0].data.id,identical[1].data.id);assert.equal(identical.filter(r=>r.data.replayed).length,1);assert.deepEqual((await counts(db)).map((v,i)=>v-before[i]),[1n,1n,1n,0n,1n,1n]);
    await expect(request('POST',skus,{...h('OWNER','WEB',false),'idempotency-key':randomUUID()},skuBody('EX_DENIED')),403);
    await expect(request('POST',skus,{...h('OWNER','WEB',true),'x-csrf-token':'bad','idempotency-key':randomUUID()},skuBody('EX_DENIED')),403);
    await expect(request('POST',skus,{...h('OWNER','MINI',false),...h('OWNER','WEB',true),'idempotency-key':randomUUID()},skuBody('EX_DENIED')),401);
    await expect(request('POST',skus,h('OWNER','MINI',false),skuBody('EX_DENIED')),400);
    await expect(request('POST',skus,{...h('OWNER','MINI',false),'idempotency-key':randomUUID(),'content-type':'text/plain'},skuBody('EX_DENIED')),415);
  });
  await t.test('[示例] direct database rejects missing/cross-tenant base and first version, invalid ratios/dates, immutable history, conflict replacement and invalid links',async()=>{
    const pre=await counts(db),reject=work=>assert.rejects(db.transaction(work));
    async function rawSku(tx,sid,uid,code,name='[示例] 中文',spec='[示例] 规格',o=org,baseVersion=1){
      await tx.execute(sql`INSERT INTO sku(id,org_id,code,name,spec,status,version,base_unit_id,base_version) VALUES(${sid},${o},${code},${name},${spec},'ACTIVE',1,${uid},${baseVersion})`);
    }
    async function rawUnit(tx,sid,uid,code,status='ACTIVE',initial=1,name='[示例] 中文单位',o=org){
      await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${uid},${o},${sid},${code},${name},${status},1,${initial})`);
    }
    async function rawVersion(tx,sid,uid,v,date,a,b,o=org){await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${o},${sid},${uid},${v},${date},${a},${b})`);}
    const candidate=(work)=>reject(async tx=>{const sid=randomUUID(),uid=randomUUID();await work(tx,sid,uid);});
    await candidate((tx,sid,uid)=>rawSku(tx,sid,uid,'EX_NO_BASE'));
    await candidate(async(tx,sid,uid)=>{await rawSku(tx,sid,uid,'EX_RICE');await rawUnit(tx,sid,uid,'KG');await rawVersion(tx,sid,uid,1,'2000-01-01',1,1);});
    await candidate((tx,sid)=>rawSku(tx,sid,ids.base,'EX_CROSS_SKU_BASE'));
    const foreignBase=ok(await get('FOREIGN',skus+'/'+ids.foreign)).item.baseUnitId;
    await candidate((tx,sid)=>rawSku(tx,sid,foreignBase,'EX_CROSS_ORG_BASE'));
    await candidate(async(tx,sid,uid)=>{await rawSku(tx,sid,uid,'EX_NO_FIRST');await rawUnit(tx,sid,uid,'KG');});
    await candidate(async(tx,sid,uid)=>{await rawSku(tx,sid,uid,'EX_BAD_BASE_RATIO');await rawUnit(tx,sid,uid,'KG');await rawVersion(tx,sid,uid,1,'2000-01-01',2,1);});
    await candidate(async(tx,sid,uid)=>{await rawSku(tx,sid,uid,'EX_BAD_BASE_STATUS');await rawUnit(tx,sid,uid,'KG','INACTIVE');await rawVersion(tx,sid,uid,1,'2000-01-01',1,1);});
    await candidate((tx,sid,uid)=>rawSku(tx,sid,uid,'EX_BAD_BASE_VERSION','[示例] 名称','',org,2));
    await reject(tx=>rawUnit(tx,ids.rice,randomUUID(),'NO_FIRST'));
    await reject(async tx=>{const u=randomUUID();await rawUnit(tx,ids.rice,u,'BOX');await rawVersion(tx,ids.rice,u,1,'2000-01-01',1,1);});
    await reject(tx=>rawUnit(tx,ids.rice,randomUUID(),'BAD_INITIAL','ACTIVE',2));
    await reject(tx=>rawUnit(tx,ids.rice,randomUUID(),'FOREIGN','ACTIVE',1,'异公司',foreignOrg));
    await reject(tx=>rawVersion(tx,ids.second,ids.box,1,'2000-01-01',1,1));
    for(const [v,date,a,b] of [[4,dayAfter,1,1],[1,tomorrow,1,1],[3,'2026-02-30',1,1],[3,dayAfter,0,1],[3,dayAfter,1,0],[3,dayAfter,2,4]])await reject(tx=>rawVersion(tx,ids.rice,ids.box,v,date,a,b));
    // Valid next version but duplicate date, and invalid reduced ratio on otherwise valid identity.
    await reject(tx=>rawVersion(tx,ids.rice,ids.box,3,tomorrow,2,1));
    await reject(tx=>rawVersion(tx,ids.rice,ids.box,3,dayAfter,2,4));
    await reject(tx=>rawVersion(tx,ids.rice,ids.base,2,tomorrow,1,1));
    await reject(tx=>tx.execute(sql`UPDATE sku_unit SET status='INACTIVE',identity_version=2 WHERE id=${ids.base}`));
    await reject(tx=>tx.execute(sql`UPDATE sku SET base_unit_id=${ids.box},version=version+1 WHERE id=${ids.rice}`));
    await reject(tx=>tx.execute(sql`UPDATE sku SET code='CHANGED',version=version+1 WHERE id=${ids.rice}`));
    await reject(tx=>tx.execute(sql`UPDATE sku_unit SET initial_version=2,identity_version=identity_version+1 WHERE id=${ids.box}`));
    await reject(tx=>tx.execute(sql`UPDATE sku_unit SET name='CHANGED',identity_version=identity_version+1 WHERE id=${ids.box}`));
    await reject(tx=>tx.execute(sql`UPDATE sku_unit_version SET numerator=3 WHERE org_id=${org} AND sku_id=${ids.rice} AND unit_id=${ids.box} AND version=1`));
    await reject(tx=>tx.execute(sql`UPDATE sku_unit_version SET effective_from='2001-01-01' WHERE org_id=${org} AND sku_id=${ids.rice} AND unit_id=${ids.box} AND version=1`));
    await reject(tx=>tx.execute(sql`DELETE FROM sku_unit_version WHERE org_id=${org} AND sku_id=${ids.rice} AND unit_id=${ids.box} AND version=2`));
    await reject(tx=>tx.execute(sql`DELETE FROM sku_unit WHERE id=${ids.box}`));await reject(tx=>tx.execute(sql`DELETE FROM sku WHERE id=${ids.rice}`));
    for(const [pid,sid] of [[overhead,ids.second],[unconfigured,ids.second],[foreignP,ids.rice],[p2,ids.inactive],[p2,ids.foreign]])await reject(tx=>tx.execute(sql`INSERT INTO project_sku(org_id,project_id,sku_id,status,valid_from,version) VALUES(${org},${pid},${sid},'INACTIVE','2000-01-01',1)`));
    await reject(tx=>tx.execute(sql`DELETE FROM project_sku WHERE org_id=${org} AND project_id=${p1} AND sku_id=${ids.rice}`));
    if(db.dialect==='sqlite'){
      for(const statement of [
        sql`INSERT OR REPLACE INTO sku SELECT * FROM sku WHERE id=${ids.rice}`,
        sql`INSERT OR REPLACE INTO sku_unit SELECT * FROM sku_unit WHERE id=${ids.box}`,
        sql`INSERT OR REPLACE INTO sku_unit_version SELECT * FROM sku_unit_version WHERE org_id=${org} AND sku_id=${ids.rice} AND unit_id=${ids.box} AND version=2`,
        sql`INSERT OR REPLACE INTO project_sku SELECT * FROM project_sku WHERE org_id=${org} AND project_id=${p1} AND sku_id=${ids.rice}`,
        sql`INSERT OR REPLACE INTO sku_master_audit_event SELECT * FROM sku_master_audit_event LIMIT 1`,
        sql`INSERT OR REPLACE INTO sku_master_command SELECT * FROM sku_master_command LIMIT 1`,
      ])await reject(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(statement);});
    }else{
      await reject(tx=>tx.execute(sql`INSERT INTO sku_unit_version SELECT * FROM sku_unit_version WHERE org_id=${org} AND sku_id=${ids.rice} AND unit_id=${ids.box} AND version=2 ON CONFLICT(org_id,sku_id,unit_id,version) DO UPDATE SET numerator=excluded.numerator`));
    }
    // Prove the minimum C0/DEL policy through complete valid create flows, not a missing-version false negative.
    for(const c of [...Array.from({length:32},(_,i)=>i),127]){
      const bad='A'+String.fromCharCode(c)+'B',sid=randomUUID(),uid=randomUUID();
      await reject(async tx=>{await rawSku(tx,sid,uid,'EX_CONTROL',bad);await rawUnit(tx,sid,uid,'BASE');await rawVersion(tx,sid,uid,1,'2000-01-01',1,1);});
      await reject(tx=>tx.execute(sql`UPDATE sku SET spec=${bad},version=version+1 WHERE id=${ids.rice}`));
      await reject(tx=>tx.execute(sql`UPDATE sku SET name=${bad},version=version+1 WHERE id=${ids.rice}`));
      await reject(async tx=>{const u=randomUUID();await rawUnit(tx,ids.rice,u,'EX_CONTROL_UNIT','ACTIVE',1,bad);await rawVersion(tx,ids.rice,u,1,'2000-01-01',1,1);});
    }
    // Full positive DB transaction with Chinese, deferred anchors and exact ratio, then deliberate rollback.
    await assert.rejects(db.transaction(async tx=>{
      const sid=randomUUID(),uid=randomUUID(),alt=randomUUID();await rawSku(tx,sid,uid,'EX_POS');await rawUnit(tx,sid,uid,'BASE');await rawVersion(tx,sid,uid,1,'2000-01-01',1,1);
      await rawUnit(tx,sid,alt,'ALT');await rawVersion(tx,sid,alt,1,'2000-01-01',12,1);await rawVersion(tx,sid,alt,2,'2000-01-02',12,1);assert.equal((await tx.query(sql`SELECT name FROM sku WHERE id=${sid}`))[0].name,'[示例] 中文');throw new Error('fixture positive rollback');
    }),/fixture positive rollback/);
    assert.deepEqual(await counts(db),pre);
  });
  await t.test('[示例] immutable PII-free SKU command/audit, failed real audit rolls back SKU+base+version; no historical financial write; revoke old tokens',async()=>{
    const before=await counts(db),audit=await db.read(sql`SELECT * FROM sku_master_audit_event ORDER BY id`),commands=await db.read(sql`SELECT * FROM sku_master_command`);
    assert.equal(BigInt(audit.length),before[4]);assert.equal(audit.length,commands.length);assert(audit.every(x=>Object.keys(x).sort().join(',')===['id','org_id','actor_id','request_id','operation','project_id','sku_id','unit_id','unit_version','project_kind','before_version','after_version','before_status','after_status','changed_mask','occurred_ms'].sort().join(',')));
    const raw=JSON.stringify(audit,(_,v)=>typeof v==='bigint'?String(v):v);assert(!raw.includes('[示例]')&&!raw.includes('包装规格')&&!raw.includes(passwords.OWNER));
    const a=audit[0],c=commands[0];await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE sku_master_audit_event SET changed_mask=1 WHERE id=${a.id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM sku_master_audit_event WHERE id=${a.id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE sku_master_command SET request_hash=${'0'.repeat(64)} WHERE audit_id=${c.audit_id}`)));await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM sku_master_command WHERE audit_id=${c.audit_id}`)));
    const failKey=randomUUID();await assert.rejects(db.transaction(async tx=>{const sub=await loadEnabledSubject(tx,org,people.OWNER);await executeSkuCommand(tx,sub,'SKU_CREATE',{},skuBody('EX_ROLLBACK'),failKey,a.request_id);}));
    assert.deepEqual(await counts(db),before);assert.equal((await db.read(sql`SELECT id FROM sku WHERE org_id=${org} AND code='EX_ROLLBACK'`)).length,0);
    assert.equal((await db.read(sql`SELECT idem_key FROM sku_master_command WHERE idem_key=${failKey}`)).length,0);
    assert.deepEqual(await ledger(db),oldLedger);
    // Real scope revocation invalidates both existing channels, and newly logged-in user is still isolated.
    await db.transaction(tx=>tx.execute(sql`DELETE FROM project_member WHERE org_id=${org} AND user_id=${people.WAREHOUSE} AND project_id=${p1} AND role_code='WAREHOUSE'`));
    for(const ch of ['WEB','MINI']){await expect(get('WAREHOUSE',selection(p1,ids.rice),ch),401);await login('WAREHOUSE',ch);await expect(get('WAREHOUSE',selection(p1,ids.rice),ch),404);assert.equal(ok(await get('WAREHOUSE',selection(pool,ids.rice),ch)).item.id,ids.rice);}
    // Replaying an old owner command cannot bypass revoked authority.
    await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${org} AND user_id=${people.OWNER} AND role_code='OWNER'`));
    await expect(act('POST',skus,skuBody('EX_RICE'),createKey,'WEB'),401);await login('OWNER','MINI');await expect(act('POST',skus,skuBody('EX_RICE'),createKey,'MINI'),403);
    assert.deepEqual(await counts(db),before);assert.deepEqual(await ledger(db),oldLedger);
  });
}

export async function runSkuUpgrade(t,fixture){
  const {db}=fixture;t.after(()=>fixture.close());const org=randomUUID(),project=randomUUID(),customer=randomUUID(),noRole=randomUUID();const ids=Object.fromEntries(ROLE_CODES.map(r=>[r,randomUUID()])),pw=Object.fromEntries(ROLE_CODES.map(r=>[r,freshPassword()]));
  const before=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(before.length,4);assert.equal(before[3].migration_name,'20261230000400_core_project_customer');
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EXAMPLE_UPGRADE_SKU')`);
    await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${project},${org},'EXAMPLE_EXISTING_PROJECT')`);
    await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES(${org},${project},'[示例] 旧项目','BUSINESS','ACTIVE','2000-01-01',NULL,1)`);
    await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${org},'EXAMPLE_EXISTING_CUSTOMER','[示例] 旧客户','ACTIVE',1)`);
    await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${project},${customer},'ACTIVE','2000-01-01',NULL,1)`);
    await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${noRole},${org},'example_no_role',1)`);
    for(const r of ROLE_CODES){const id=ids[r];await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${id},${org},${'example_'+r.toLowerCase()},1)`);await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${id},${r})`);if(r!=='OWNER')await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${id},${r},${project})`);}
  });
  await seedPosting(db,org,project,ids.SALESPERSON,ids.OWNER,ids.FINANCE);
  // Real old 00400 command and audit history, before fifth migration.
  const {executeMasterCommand}=await import('../../packages/db/dist/index.js');
  await db.transaction(async tx=>{const owner=await loadEnabledSubject(tx,org,ids.OWNER);await executeMasterCommand(tx,owner,'CUSTOMER_PATCH',{customerId:customer},{expectedVersion:'1',name:'[示例] 旧客户改名'},randomUUID(),randomUUID());});
  const oldLedger=await ledger(db),oldProfiles=await db.read(sql`SELECT * FROM project_profile`),oldCustomer=await db.read(sql`SELECT * FROM customer`),oldLinks=await db.read(sql`SELECT * FROM project_customer`),oldAudit=await db.read(sql`SELECT * FROM master_audit_event`),oldCommand=await db.read(sql`SELECT * FROM master_command`);
  assert.equal(oldLedger[0].length,1);assert.equal(oldAudit.length,1);assert.equal(oldCommand.length,1);
  for(const r of ROLE_CODES)await setFixturePassword(db,CONFIRM,org,ids[r],pw[r]);
  const now=Date.now(),service=AuthSessions.fixture(db,CONFIRM,randomBytes(32),()=>now),tokens=[],versions={};
  for(const r of ROLE_CODES){versions[r]=(await db.transaction(tx=>loadEnabledSubject(tx,org,ids[r]))).authVersion;for(const ch of ['WEB','MINI']){const token=await service.login(ch,{orgCode:'EXAMPLE_UPGRADE_SKU',login:'example_'+r.toLowerCase(),password:pw[r]},{requestId:randomUUID(),ip:'127.0.0.1'});assert.equal(token.kind,'ok');assert.equal((await service.identity(ch,token.token)).userId,ids[r]);tokens.push({r,ch,token:token.token});}}
  const noRoleBefore=(await db.transaction(tx=>loadEnabledSubject(tx,org,noRole))).authVersion;
  await fixture.migrate();const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(after.length,5);assert.equal(after[4].migration_name,'20261230000500_core_sku_unit');assert.deepEqual(after.slice(0,4),before);
  for(const r of ROLE_CODES){const sub=await db.transaction(tx=>loadEnabledSubject(tx,org,ids[r]));assert.equal(sub.authVersion,versions[r]+1n);assert(await db.transaction(tx=>authorize(tx,sub,{orgId:org,action:'master.sku.read',projectIds:[project]})));}
  assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,org,noRole))).authVersion,noRoleBefore);
  for(const {ch,token} of tokens)await assert.rejects(service.identity(ch,token),e=>e.statusCode===401);
  for(const r of ROLE_CODES){const fresh=await service.login('MINI',{orgCode:'EXAMPLE_UPGRADE_SKU',login:'example_'+r.toLowerCase(),password:pw[r]},{requestId:randomUUID(),ip:'127.0.0.1'});assert.equal(fresh.kind,'ok');assert.equal((await service.identity('MINI',fresh.token)).userId,ids[r]);}
  assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n,0n]);await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),after);
  assert.deepEqual(await db.read(sql`SELECT * FROM project_profile`),oldProfiles);assert.deepEqual(await db.read(sql`SELECT * FROM customer`),oldCustomer);assert.deepEqual(await db.read(sql`SELECT * FROM project_customer`),oldLinks);assert.deepEqual(await db.read(sql`SELECT * FROM master_audit_event`),oldAudit);assert.deepEqual(await db.read(sql`SELECT * FROM master_command`),oldCommand);assert.deepEqual(await ledger(db),oldLedger);
}
