import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { buildApp } from '../../apps/api/dist/app.js';
import { AuthSessions,ROLE_CODES,loadEnabledSubject,sql,fieldBigInt,recordFoundationPosting,authorize,listMasterProjectLinks,readMasterProjectLink } from '../../packages/db/dist/index.js';
import { setFixturePassword } from '../../packages/db/dist/fixture.js';

const CONFIRM='ISOLATED_TEST_ONLY';
const freshPassword=()=>randomBytes(24).toString('base64url');
const key=()=>randomUUID();
const active={status:'ACTIVE',validFrom:'2000-01-01',validUntilExclusive:null};
const master='/api/v1/core/master',projects=master+'/projects',customers=master+'/customers';
async function loopbackPort(){
  const server=createServer();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));return port;
}
function cookieInfo(response){
  const lines=response.headers.getSetCookie(),s=lines.find(x=>x.startsWith('__Host-xph_session=')),c=lines.find(x=>x.startsWith('__Host-xph_csrf='));
  assert(s&&c&&s.includes('HttpOnly')&&s.includes('Secure')&&s.includes('SameSite=Strict'));
  return {cookie:s.split(';')[0]+'; '+c.split(';')[0],csrf:c.split(';')[0].slice('__Host-xph_csrf='.length)};
}
const projectBody=(code,kind='BUSINESS',overrides={})=>({code,name:'[示例] '+code,kind,...active,...overrides});
const initialProfile=(name,overrides={})=>({expectedVersion:'0',name,kind:'BUSINESS',...active,...overrides});
const customerBody=(code,overrides={})=>({code,name:'[示例] 客户 '+code,status:'ACTIVE',...overrides});
const linkBody=(customerId,overrides={})=>({customerId,...active,...overrides});
async function seedHistoricalPosting(db,orgId,projectId,makerId,approverId,actorId){
  const headerId=randomUUID(),sourceLineId=randomUUID();
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
      VALUES(${headerId},${orgId},${projectId},'TEST',${'EXAMPLE_LEDGER_'+randomUUID()},'APPROVED',1,${makerId},${approverId})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${sourceLineId},${orgId},${projectId},${headerId},1)`);
  });
  return recordFoundationPosting(db,{orgId,projectId,sourceLineId,actorId,eventKind:'FOUNDATION_TEST',occurrence:randomUUID(),
    expectedVersion:1,idempotencyKey:randomUUID(),businessDay:'2026-12-30',lines:[
      {accountCode:'EXAMPLE_DEBIT',debitCents:'9007199254740993',creditCents:'0'},
      {accountCode:'EXAMPLE_CREDIT',debitCents:'0',creditCents:'9007199254740993'}]});
}
async function historicalLedger(db){
  return Promise.all([
    db.read(sql`SELECT * FROM posting_event ORDER BY id`),db.read(sql`SELECT * FROM journal_event ORDER BY posting_id`),
    db.read(sql`SELECT * FROM journal_line ORDER BY id`),db.read(sql`SELECT * FROM idempotency ORDER BY posting_id`),
    db.read(sql`SELECT * FROM outbox ORDER BY posting_id`),db.read(sql`SELECT * FROM doc_header ORDER BY id`),
    db.read(sql`SELECT * FROM doc_line ORDER BY id`),
  ]);
}

export async function runMasterSuite(t,fixture){
  const {db}=fixture;let app,otherApp;t.after(async()=>{try{if(app)await app.close();if(otherApp)await otherApp.close();}finally{await fixture.close();}});
  const org=randomUUID(),foreignOrg=randomUUID(),p1=randomUUID(),p2=randomUUID(),old=randomUUID(),foreignP=randomUUID(),badAnchor=randomUUID(),past=randomUUID(),future=randomUUID();
  const historical=randomUUID(),roleIds=Object.fromEntries([...ROLE_CODES,'DUAL','FOREIGN'].map(r=>[r,randomUUID()]));
  const passwords=Object.fromEntries(Object.keys(roleIds).map(r=>[r,freshPassword()]));
  const ids={};const web={},mini={};let origin,otherOrigin,service,firstCommand,firstKey,oldLedger;
  const rateKey=randomBytes(32),loginName=r=>'example_master_'+r.toLowerCase();
  const orgCode=r=>r==='FOREIGN'?'EXAMPLE_FOREIGN':'EXAMPLE_MASTER';
  const request=async(method,path,headers={},body,at=origin)=>{
    const req={method,headers:{...headers}};
    if(body!==undefined){req.headers['content-type']??='application/json';req.body=JSON.stringify(body);}
    const response=await fetch(at+path,req),raw=await response.text();
    assert(response.headers.get('x-request-id'));assert.equal(response.headers.get('cache-control'),'no-store');
    return {status:response.status,data:response.headers.get('content-type')?.includes('json')?JSON.parse(raw):null,response,raw};
  };
  const h=(role,channel='WEB',write=false)=>channel==='WEB'?{cookie:web[role].cookie,...(write?{origin,'x-csrf-token':web[role].csrf}:{})}:{authorization:'Bearer '+mini[role]};
  const read=(role,path,channel='WEB')=>request('GET',path,h(role,channel));
  const write=(role,method,path,body,k=key(),channel='WEB',at=origin)=>request(method,path,{...h(role,channel,true),'idempotency-key':k},body,at);
  async function login(role,channel){
    const result=await request('POST','/api/v1/auth/'+channel.toLowerCase()+'/login',channel==='WEB'?{origin}:{},{orgCode:orgCode(role),login:loginName(role),password:passwords[role]});
    assert.equal(result.status,200);
    if(channel==='WEB')web[role]=cookieInfo(result.response);else mini[role]=result.data.accessToken;
    const me=await request('GET','/api/v1/auth/'+channel.toLowerCase()+'/me',h(role,channel));
    assert.equal(me.status,200);assert.equal(me.data.userId,roleIds[role]);assert.equal(me.data.orgId,role==='FOREIGN'?foreignOrg:org);
  }
  async function auditCounts(){
    const r=(await db.read(sql`SELECT (SELECT COUNT(*) FROM master_audit_event) AS audit,(SELECT COUNT(*) FROM master_command) AS commands`))[0];
    return [fieldBigInt(r.audit),fieldBigInt(r.commands)];
  }
  const ok=result=>{assert.equal(result.status,200);assert(result.data.requestId);return result.data;};

  await t.test('[示例] actual 00400 fresh migration no seeded customer/profile/map or commands; six separate Web and Mini accounts real loopback',async()=>{
    for(const statement of [sql`SELECT COUNT(*) AS n FROM project_profile`,sql`SELECT COUNT(*) AS n FROM customer`,sql`SELECT COUNT(*) AS n FROM project_customer`,sql`SELECT COUNT(*) AS n FROM master_audit_event`,sql`SELECT COUNT(*) AS n FROM master_command`])
      assert.equal(fieldBigInt((await db.read(statement))[0].n),0n);
    await db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EXAMPLE_MASTER'),(${foreignOrg},'EXAMPLE_FOREIGN')`);
      for(const [id,o,c] of [[p1,org,'EXAMPLE_A'],[p2,org,'EXAMPLE_B'],[old,org,'EXAMPLE_OLD'],[badAnchor,org,'EXAMPLE_UNCONFIG'],[past,org,'EXAMPLE_PAST'],[future,org,'EXAMPLE_FUTURE'],[foreignP,foreignOrg,'EXAMPLE_A']])
        await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${id},${o},${c})`);
      for(const [role,user] of Object.entries(roleIds)){
        const o=role==='FOREIGN'?foreignOrg:org;
        await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${user},${o},${loginName(role)},1)`);
        const roles=role==='DUAL'?['ADMIN','SALESPERSON']:[role==='FOREIGN'?'OWNER':role];
        for(const r of roles){
          await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${user},${r})`);
          if(r!=='OWNER'){
            const project=role==='DUAL'&&r==='SALESPERSON'?p2:p1;
            await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${user},${r},${project})`);
            if(role==='SALESPERSON'){
              for(const extra of [old,past,future])await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${user},${r},${extra})`);
            }
          }
        }
      }
      await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
        VALUES(${historical},${org},${old},'SALES_ORDER','EXAMPLE_HIST','DRAFT',1,${roleIds.SALESPERSON},NULL)`);
    });
    await seedHistoricalPosting(db,org,old,roleIds.SALESPERSON,roleIds.OWNER,roleIds.FINANCE);
    oldLedger=await historicalLedger(db);
    assert.equal(oldLedger[0].length,1);assert.equal(oldLedger[2].length,2);
    for(const role of Object.keys(roleIds))await setFixturePassword(db,CONFIRM,role==='FOREIGN'?foreignOrg:org,roleIds[role],passwords[role]);
    service=AuthSessions.fixture(db,CONFIRM,rateKey);
    const def=buildApp();try{assert.equal((await def.inject({method:'GET',url:projects})).statusCode,404);}finally{await def.close();}
    const port=await loopbackPort();origin='http://127.0.0.1:'+port;app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin}});
    await app.listen({port,host:'127.0.0.1'});
    for(const r of [...ROLE_CODES,'DUAL','FOREIGN'])for(const channel of ['WEB','MINI'])await login(r,channel);
    const list=ok(await read('OWNER',projects+'?limit=200'));
    assert.equal(list.total,'6');assert(list.items.every(x=>x.version==='0'&&x.status==='UNCONFIGURED'&&x.kind===null&&x.name===null));
    assert.equal(ok(await read('SALESPERSON',projects)).total,'0');
    assert.equal((await read('SALESPERSON',projects+'/'+old)).status,404);
    assert.equal((await read('SALESPERSON','/api/v1/core/document-headers/'+historical)).status,200);
  });

  await t.test('[示例] explicit version-zero old-anchor configure; idempotent canonical receipt, no second write/audit, stale CAS and strict body',async()=>{
    const body=initialProfile('[示例] 项目甲');
    firstKey=key();
    firstCommand=ok(await write('OWNER','PATCH',projects+'/'+p1,body,firstKey));
    assert.equal(firstCommand.id,p1);assert.equal(firstCommand.version,'1');assert.equal(firstCommand.replayed,false);
    const before=await auditCounts();
    const replay=ok(await write('OWNER','PATCH',projects+'/'+p1,{...active,name:body.name,kind:'BUSINESS',expectedVersion:'0'},firstKey,'MINI'));
    assert.equal(replay.id,p1);assert.equal(replay.version,'1');assert.equal(replay.replayed,true);
    assert.deepEqual(await auditCounts(),before);
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,{...body,name:'[示例] 不同内容'},firstKey)).status,409);
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,body)).status,409);
    assert.equal((await write('OWNER','PATCH',projects+'/'+badAnchor,{expectedVersion:'0',name:'[示例] 不完整'})).status,422);
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,{expectedVersion:'1',kind:'OVERHEAD'})).status,422);
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,{expectedVersion:'01',name:'[示例] 不规范'})).status,400);
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,{expectedVersion:'1',orgId:foreignOrg,name:'[示例] 非法'})).status,400);
    assert.equal((await write('OWNER','PATCH',projects+'/'+foreignP,initialProfile('[示例] 跨域'))).status,404);
    const patch=ok(await write('OWNER','PATCH',projects+'/'+p1,{expectedVersion:'1',name:'[示例] 项目甲改名'}));assert.equal(patch.version,'2');
    assert.equal(ok(await write('OWNER','PATCH',projects+'/'+p1,body,firstKey)).version,'1');
    assert.equal(ok(await read('OWNER',projects+'/'+p1)).item.name,'[示例] 项目甲改名');
    assert.equal((await write('OWNER','PATCH',projects+'/'+p1,{expectedVersion:'2',name:'[示例] 项目甲改名'})).status,422);
    for(const [pid,n,overrides] of [[p2,'[示例] 项目乙',{}],[old,'[示例] 历史已停用',{status:'INACTIVE'}],[past,'[示例] 过期',{validUntilExclusive:'2001-01-01'}],[future,'[示例] 未来',{validFrom:'9999-01-01'}]]){
      assert.equal(ok(await write('OWNER','PATCH',projects+'/'+pid,initialProfile(n,overrides))).version,'1');
    }
    assert.equal(ok(await write('FOREIGN','PATCH',projects+'/'+foreignP,initialProfile('[示例] 异公司项目'),key(),'MINI')).version,'1');
    assert.equal(ok(await read('OWNER',projects+'/'+badAnchor)).item.version,'0');
    assert.equal((await read('SALESPERSON',projects+'/'+old)).status,404);
    assert.equal((await read('SALESPERSON',projects+'/'+past)).status,404);
    assert.equal((await read('SALESPERSON',projects+'/'+future)).status,404);
    assert.equal((await read('SALESPERSON','/api/v1/core/document-headers/'+historical)).status,200);
  });

  await t.test('[示例] system-kind uniqueness, date validation, owner company maintenance and absence of unauthorized scopes',async()=>{
    const created=ok(await write('OWNER','POST',projects,projectBody('EXAMPLE_POOL','COMMON_POOL'),key(),'MINI'));ids.pool=created.id;
    ids.overhead=ok(await write('OWNER','POST',projects,projectBody('EXAMPLE_OVERHEAD','OVERHEAD'))).id;
    const count=ok(await read('OWNER',projects+'?limit=200')).total;
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_POOL2','COMMON_POOL'))).status,409);
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_O2','OVERHEAD'))).status,409);
    assert.equal(ok(await read('OWNER',projects+'?limit=200')).total,count);
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_A'))).status,409);
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_BAD_DATE','BUSINESS',{validFrom:'2026-02-30'}))).status,422);
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_INVALID_RANGE','BUSINESS',{validFrom:'2026-01-01',validUntilExclusive:'2026-01-01'}))).status,422);
    assert.equal((await write('OWNER','POST',projects,projectBody('EXAMPLE_LEAP','BUSINESS',{validFrom:'2024-02-29'}))).status,200);
    assert.equal((await write('SALESPERSON','POST',projects,projectBody('EXAMPLE_FORBIDDEN'))).status,403);
    assert.equal((await write('PURCHASER','PATCH',projects+'/'+p1,{expectedVersion:'2',name:'[示例] 无权'},key(),'MINI')).status,403);
    for(const r of ROLE_CODES.filter(x=>x!=='OWNER')){
      for(const channel of ['WEB','MINI']){
        const list=ok(await read(r,projects+'?limit=1',channel));assert.equal(list.total,'1');assert.equal(list.items[0].id,p1);
        const next=ok(await read(r,projects+'?limit=1&after='+p1,channel));assert.equal(next.total,'1');assert.deepEqual(next.items,[]);
        assert.equal((await read(r,projects+'/'+p1,channel)).status,200);
        for(const pid of [p2,foreignP,ids.pool,badAnchor,randomUUID()])assert.equal((await read(r,projects+'/'+pid,channel)).status,404);
      }
    }
    assert.equal(ok(await read('DUAL',projects)).total,'2');
    assert.equal((await read('OWNER',projects+'/'+foreignP)).status,404);
    assert.equal(ok(await read('FOREIGN',projects)).total,'1');
    assert.equal((await read('OWNER',projects+'?limit=201')).status,400);
    assert.equal((await read('OWNER',projects+'?orgId='+foreignOrg)).status,400);
    const ownerPage=ok(await read('OWNER',projects+'?limit=2'));
    const ownerNext=ok(await read('OWNER',projects+'?limit=2&after='+ownerPage.items.at(-1).id));assert.equal(ownerNext.total,ownerPage.total);
    assert(ownerNext.items.every(x=>!ownerPage.items.some(y=>y.id===x.id)));
  });

  await t.test('[示例] customer master codes are org-unique and immutable; mappings same-org business only, rebind uses versioned existing link',async()=>{
    const createKey=key(),body=customerBody('EXAMPLE_C1');
    ids.c1=ok(await write('OWNER','POST',customers,body,createKey)).id;
    const before=await auditCounts(),replay=ok(await write('OWNER','POST',customers,{status:'ACTIVE',name:body.name,code:body.code},createKey,'MINI'));
    assert.equal(replay.id,ids.c1);assert.equal(replay.replayed,true);assert.deepEqual(await auditCounts(),before);
    assert.equal((await write('OWNER','POST',customers,{...body,name:'[示例] 另一名称'},createKey)).status,409);
    ids.c2=ok(await write('OWNER','POST',customers,customerBody('EXAMPLE_C2'))).id;
    ids.c3=ok(await write('OWNER','POST',customers,customerBody('EXAMPLE_C3',{status:'INACTIVE'}))).id;
    ids.c4=ok(await write('OWNER','POST',customers,customerBody('EXAMPLE_C4'))).id;
    ids.fc=ok(await write('FOREIGN','POST',customers,customerBody('EXAMPLE_C1'),key(),'MINI')).id;
    assert.equal((await write('OWNER','POST',customers,body)).status,409);
    assert.equal((await write('OWNER','PATCH',customers+'/'+ids.fc,{expectedVersion:'1',name:'[示例] 非法'})).status,404);
    assert.equal((await write('OWNER','PATCH',customers+'/'+ids.c1,{expectedVersion:'1',code:'EXAMPLE_NEW'})).status,400);
    assert.equal((await write('FINANCE','POST',customers,customerBody('EXAMPLE_NO'))).status,403);
    assert.equal(ok(await read('OWNER',customers)).total,'4');
    assert.equal(ok(await read('FOREIGN',customers)).total,'1');
    assert.equal((await read('FINANCE',customers)).status,403);
    const base=projects+'/'+p1+'/customer-links',linkKey=key();
    const first=ok(await write('OWNER','POST',base,linkBody(ids.c1),linkKey));assert.equal(first.projectId,p1);assert.equal(first.customerId,ids.c1);
    assert.equal(ok(await write('OWNER','POST',base,linkBody(ids.c1),linkKey,'MINI')).replayed,true);
    assert.equal((await write('OWNER','POST',base,linkBody(ids.c1))).status,409);
    assert.equal((await write('OWNER','POST',base,linkBody(ids.fc))).status,404);
    assert.equal((await write('OWNER','POST',projects+'/'+foreignP+'/customer-links',linkBody(ids.c1))).status,404);
    for(const pid of [ids.pool,ids.overhead,badAnchor,old])assert.equal((await write('OWNER','POST',projects+'/'+pid+'/customer-links',linkBody(ids.c2))).status,422);
    assert.equal((await write('OWNER','POST',base,linkBody(ids.c3))).status,422);
    assert.equal((await write('OWNER','POST',base,linkBody(ids.c4,{validFrom:'2025-04-31'}))).status,422);
    assert.equal(ok(await write('OWNER','POST',base,linkBody(ids.c4,{validFrom:'9999-01-01'}))).version,'1');
    assert.equal(ok(await write('OWNER','POST',projects+'/'+p2+'/customer-links',linkBody(ids.c2))).version,'1');
    assert.equal(ok(await write('OWNER','POST',base,linkBody(ids.c2,{validUntilExclusive:'2001-01-01'}))).version,'1');
    assert.equal(ok(await write('FOREIGN','POST',projects+'/'+foreignP+'/customer-links',linkBody(ids.fc),key(),'MINI')).version,'1');
    assert.equal(ok(await write('OWNER','PATCH',base+'/'+ids.c1,{expectedVersion:'1',status:'INACTIVE'})).version,'2');
    assert.equal((await read('SALESPERSON',projects+'/'+p1+'/customers/'+ids.c1)).status,404);
    assert.equal((await write('OWNER','POST',base,linkBody(ids.c1))).status,409);
    const maintenance=ok(await read('OWNER',base+'/'+ids.c1,'MINI')).item;
    assert.equal(maintenance.linkStatus,'INACTIVE');assert.equal(maintenance.linkVersion,'2');
    assert.equal((await write('OWNER','PATCH',base+'/'+ids.c1,{expectedVersion:first.version,status:'ACTIVE'})).status,409);
    assert.equal(ok(await write('OWNER','PATCH',base+'/'+ids.c1,{expectedVersion:maintenance.linkVersion,status:'ACTIVE'})).version,'3');
  });

  await t.test('[示例] six-role Web/Mini scoped customer reads, role-specific scope (mixed-role user), valid-only pagination and uniform private 404',async()=>{
    const list=projects+'/'+p1+'/customers',detail=list+'/'+ids.c1;
    for(const role of ROLE_CODES)for(const channel of ['WEB','MINI']){
      const r=await read(role,list,channel),d=await read(role,detail,channel);
      if(['OWNER','FINANCE','SALESPERSON'].includes(role)){
        assert.equal(r.status,200);assert.equal(r.data.total,'1');assert.equal(d.status,200);
        const item=d.data.item;assert.equal(item.id,ids.c1);assert.equal(item.linkVersion,'3');
        assert.deepEqual(Object.keys(item).sort(),['id','orgId','projectId','code','name','status','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'].sort());
        assert.equal(ok(await read(role,list+'?limit=1&after='+ids.c1,channel)).total,'1');
      }else{assert.equal(r.status,404);assert.equal(d.status,404);}
      if(role!=='OWNER')assert.equal((await read(role,projects+'/'+p2+'/customers/'+ids.c2,channel)).status,404);
    }
    // ADMIN scope on A must not be borrowed by SALESPERSON assigned only B.
    assert.equal((await read('DUAL',projects+'/'+p1)).status,200);
    assert.equal((await read('DUAL',list)).status,404);
    assert.equal(ok(await read('DUAL',projects+'/'+p2+'/customers','MINI')).items[0].id,ids.c2);
    const privateResponses=[];
    for(const path of [detail.replace(ids.c1,ids.fc),detail.replace(ids.c1,ids.c2),detail.replace(ids.c1,ids.c4),detail.replace(ids.c1,randomUUID()),projects+'/'+foreignP+'/customers/'+ids.fc]){
      const r=await read('SALESPERSON',path);assert.equal(r.status,404);privateResponses.push([r.data.code,r.data.message]);
    }
    assert(privateResponses.every(x=>JSON.stringify(x)===JSON.stringify(privateResponses[0])));
    assert.equal((await read('OWNER',projects+'/'+ids.pool+'/customers')).status,404);
    assert.equal((await read('OWNER',projects+'/'+foreignP+'/customers')).status,404);
    assert.equal(ok(await read('FOREIGN',projects+'/'+foreignP+'/customers')).items[0].id,ids.fc);
    assert.equal((await read('OWNER',customers+'?limit=201')).status,400);
    assert.equal((await read('SALESPERSON',detail+'?orgId='+foreignOrg)).status,400);
  });

  await t.test('[示例] approved OWNER-only dual-right link maintenance recovers live versions across clients; ordinary reads unchanged and GET does not audit',async()=>{
    const base=projects+'/'+p1+'/customer-links',ordinary=projects+'/'+p1+'/customers';
    const expectedIds=[ids.c1,ids.c2,ids.c4].sort(),beforeAudit=await auditCounts(),beforeLedger=await historicalLedger(db);
    const list=ok(await read('OWNER',base+'?limit=200','MINI'));assert.equal(list.total,'3');
    assert.deepEqual(list.items.map(x=>x.id),expectedIds);
    assert(list.items.every(x=>Object.keys(x).sort().join(',')===['id','code','name','status','version','linkStatus','linkVersion','linkValidFrom','linkValidUntilExclusive'].sort().join(',')));
    const first=ok(await read('OWNER',base+'?limit=1'));
    const second=ok(await read('OWNER',base+'?limit=1&after='+first.items[0].id,'MINI'));
    const third=ok(await read('OWNER',base+'?limit=1&after='+second.items[0].id));
    assert.deepEqual([first,second,third].map(x=>x.items[0].id),expectedIds);
    assert([first,second,third].every(x=>x.total==='3'));
    assert.equal((await read('OWNER',base+'?limit=201')).status,400);
    assert.equal((await read('OWNER',base+'/'+ids.c1+'?orgId='+foreignOrg)).status,400);
    for(const role of [...ROLE_CODES.filter(x=>x!=='OWNER'),'DUAL'])for(const channel of ['WEB','MINI']){
      assert.equal((await read(role,base,channel)).status,403);
      assert.equal((await read(role,base+'/'+ids.c1,channel)).status,403);
    }
    for(const pid of [badAnchor,ids.pool,ids.overhead,foreignP,randomUUID()]){
      assert.equal((await read('OWNER',projects+'/'+pid+'/customer-links')).status,404);
      assert.equal((await read('OWNER',projects+'/'+pid+'/customer-links/'+ids.c1)).status,404);
    }
    for(const cid of [ids.fc,ids.c3,randomUUID()])assert.equal((await read('OWNER',base+'/'+cid,'MINI')).status,404);
    assert.equal((await read('FOREIGN',base)).status,404);
    assert.equal(ok(await read('FOREIGN',projects+'/'+foreignP+'/customer-links')).items[0].id,ids.fc);
    // Deliberately remove only one catalogue edge within a disposable transaction,
    // prove BOTH action checks independently reject, then rollback the DDL/data.
    for(const missing of ['master.project.maintain','master.customer.maintain']){
      await assert.rejects(db.transaction(async tx=>{
        if(db.dialect==='sqlite')await tx.execute(sql`DROP TRIGGER guard_role_permission_delete`);
        else await tx.execute(sql`DROP TRIGGER guard_role_permission_catalog ON role_permission`);
        await tx.execute(sql`DELETE FROM role_permission WHERE role_code='OWNER' AND permission_code=${missing}`);
        const subject=await loadEnabledSubject(tx,org,roleIds.OWNER);
        const retained=missing==='master.project.maintain'?'master.customer.maintain':'master.project.maintain';
        assert(await authorize(tx,subject,{orgId:org,action:retained}));
        assert.equal(await authorize(tx,subject,{orgId:org,action:missing}),null);
        await assert.rejects(listMasterProjectLinks(tx,subject,p1),err=>err.statusCode===403);
        await assert.rejects(readMasterProjectLink(tx,subject,p1,ids.c1),err=>err.statusCode===403);
        throw new Error('fixture rollback permission edge');
      }),/fixture rollback permission edge/);
    }
    assert.equal(ok(await read('OWNER',base)).total,'3');
    const expired=ok(await read('OWNER',base+'/'+ids.c2,'MINI')).item;
    const futureLink=ok(await read('OWNER',base+'/'+ids.c4)).item;
    assert.equal(expired.linkStatus,'ACTIVE');assert.equal(expired.linkValidUntilExclusive,'2001-01-01');
    assert.equal(futureLink.linkValidFrom,'9999-01-01');
    for(const cid of [ids.c2,ids.c4])assert.equal((await read('OWNER',ordinary+'/'+cid)).status,404);
    assert.equal(ok(await read('SALESPERSON',ordinary)).total,'1');
    assert.deepEqual(await auditCounts(),beforeAudit);
    assert.deepEqual(await historicalLedger(db),beforeLedger);
    // The other client uses the returned version, not a hard-coded version.
    const fixedExpired=ok(await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:expired.linkVersion,validUntilExclusive:null},key(),'WEB'));
    const fixedFuture=ok(await write('OWNER','PATCH',base+'/'+ids.c4,{expectedVersion:futureLink.linkVersion,validFrom:'2000-01-01'},key(),'MINI'));
    assert.equal((await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:expired.linkVersion,status:'INACTIVE'},key(),'MINI')).status,409);
    assert.equal((await write('OWNER','PATCH',base+'/'+ids.c4,{expectedVersion:futureLink.linkVersion,status:'INACTIVE'})).status,409);
    assert.equal(ok(await read('OWNER',ordinary+'/'+ids.c2)).item.linkVersion,fixedExpired.version);
    assert.equal(ok(await read('SALESPERSON',ordinary+'/'+ids.c4)).item.linkVersion,fixedFuture.version);
    assert.equal(ok(await read('SALESPERSON',ordinary)).total,'3');
    // A CUSTOMER may be disabled, leaving its historical link. DB must reject
    // an ACTIVE final link (including a date edit), yet permit explicit stop.
    const disabled=ok(await write('OWNER','PATCH',customers+'/'+ids.c2,{expectedVersion:expired.version,status:'INACTIVE'}));
    const blocked=ok(await read('OWNER',base+'/'+ids.c2,'MINI')).item;
    assert.equal(blocked.status,'INACTIVE');assert.equal(blocked.linkStatus,'ACTIVE');
    assert.equal((await read('OWNER',ordinary+'/'+ids.c2)).status,404);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_customer SET valid_from='2000-02-01',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND customer_id=${ids.c2}`)));
    assert.equal((await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:blocked.linkVersion,validFrom:'2000-02-01'})).status,422);
    const stopped=ok(await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:blocked.linkVersion,status:'INACTIVE'}));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_customer SET status='ACTIVE',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND customer_id=${ids.c2}`)));
    const stoppedView=ok(await read('OWNER',base+'/'+ids.c2)).item;
    assert.equal(stoppedView.linkStatus,'INACTIVE');assert.equal(stoppedView.linkVersion,stopped.version);
    assert.equal((await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:stoppedView.linkVersion,status:'ACTIVE'},key(),'MINI')).status,422);
    ok(await write('OWNER','PATCH',customers+'/'+ids.c2,{expectedVersion:disabled.version,status:'ACTIVE'},key(),'MINI'));
    const recoveredParent=ok(await read('OWNER',base+'/'+ids.c2,'MINI')).item;
    assert.equal(recoveredParent.status,'ACTIVE');assert.equal(recoveredParent.linkStatus,'INACTIVE');
    assert.equal((await read('OWNER',ordinary+'/'+ids.c2)).status,404);
    ok(await write('OWNER','PATCH',base+'/'+ids.c2,{expectedVersion:recoveredParent.linkVersion,status:'ACTIVE'}));
    assert.equal(ok(await read('SALESPERSON',ordinary+'/'+ids.c2)).item.id,ids.c2);
  });

  await t.test('[示例] state writes require exclusive channel, origin/CSRF and idempotency; disable, re-enable and scope revocation preserve history',async()=>{
    const body={expectedVersion:'2',status:'INACTIVE'},path=projects+'/'+p1;
    assert.equal((await request('PATCH',path,{cookie:web.OWNER.cookie,origin,'idempotency-key':key()},body)).status,403);
    assert.equal((await request('PATCH',path,{cookie:web.OWNER.cookie,origin:'https://example.invalid','x-csrf-token':web.OWNER.csrf,'idempotency-key':key()},body)).status,403);
    assert.equal((await request('PATCH',path,{cookie:web.OWNER.cookie,authorization:'Bearer '+mini.OWNER,'idempotency-key':key()},body)).status,401);
    assert.equal((await request('PATCH',path,h('OWNER','MINI'),body)).status,400);
    assert.equal(ok(await write('OWNER','PATCH',path,body)).version,'3');
    assert.equal(ok(await read('OWNER',path)).item.status,'INACTIVE');
    assert.equal((await read('SALESPERSON',path)).status,404);
    assert.equal((await read('SALESPERSON',path+'/customers')).status,404);
    assert.equal((await read('OWNER',path+'/customers')).status,404);
    const maint=path+'/customer-links/'+ids.c1;
    const projectStopped=ok(await read('OWNER',maint,'MINI')).item;assert.equal(projectStopped.linkStatus,'ACTIVE');
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_customer SET valid_from='2000-03-01',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND customer_id=${ids.c1}`)));
    ok(await write('OWNER','PATCH',maint,{expectedVersion:projectStopped.linkVersion,status:'INACTIVE'}));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE project_customer SET status='ACTIVE',version=version+1 WHERE org_id=${org} AND project_id=${p1} AND customer_id=${ids.c1}`)));
    assert.equal((await read('SALESPERSON','/api/v1/core/document-headers/'+historical)).status,200);
    assert.equal(ok(await write('OWNER','PATCH',path,{expectedVersion:'3',status:'ACTIVE'},key(),'MINI')).version,'4');
    const stoppedLink=ok(await read('OWNER',maint)).item;assert.equal(stoppedLink.linkStatus,'INACTIVE');
    assert.equal((await read('OWNER',path+'/customers/'+ids.c1)).status,404);
    ok(await write('OWNER','PATCH',maint,{expectedVersion:stoppedLink.linkVersion,status:'ACTIVE'},key(),'MINI'));

    assert.equal((await read('SALESPERSON',path)).status,200);
    assert.equal(ok(await write('OWNER','PATCH',customers+'/'+ids.c1,{expectedVersion:'1',status:'INACTIVE'})).version,'2');
    assert.equal((await read('SALESPERSON',path+'/customers/'+ids.c1)).status,404);
    assert.equal(ok(await write('OWNER','PATCH',customers+'/'+ids.c1,{expectedVersion:'2',status:'ACTIVE'})).version,'3');
    assert.equal((await read('SALESPERSON',path+'/customers/'+ids.c1)).status,200);
    const oldWeb=h('SALESPERSON'),oldMini=h('SALESPERSON','MINI');
    await fixture.fork().transaction(tx=>tx.execute(sql`DELETE FROM project_member WHERE org_id=${org} AND user_id=${roleIds.SALESPERSON} AND role_code='SALESPERSON' AND project_id=${p1}`));
    assert.equal((await request('GET',projects,oldWeb)).status,401);
    assert.equal((await request('GET',projects,oldMini)).status,401);
    await login('SALESPERSON','WEB');await login('SALESPERSON','MINI');
    assert.equal(ok(await read('SALESPERSON',projects)).total,'0');
    assert.equal((await read('SALESPERSON',path)).status,404);
    assert.equal((await read('SALESPERSON',path+'/customers','MINI')).status,404);
    // While the old anchor is scoped, historical document read stays unchanged.
    assert.equal((await read('SALESPERSON','/api/v1/core/document-headers/'+historical)).status,200);
    // Even a valid original command key cannot replay through a revoked OWNER role.
    const ownerKey=key(),receipt0=ok(await write('FOREIGN','POST',customers,customerBody('EXAMPLE_FOREIGN_REPLAY'),ownerKey,'MINI'));
    await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${foreignOrg} AND user_id=${roleIds.FOREIGN} AND role_code='OWNER'`));
    assert.equal((await write('FOREIGN','POST',customers,customerBody('EXAMPLE_FOREIGN_REPLAY'),ownerKey,'MINI')).status,401);
    const relog=await request('POST','/api/v1/auth/mini/login',{}, {orgCode:orgCode('FOREIGN'),login:loginName('FOREIGN'),password:passwords.FOREIGN});
    assert.equal(relog.status,200);mini.FOREIGN=relog.data.accessToken;
    assert.equal((await write('FOREIGN','POST',customers,customerBody('EXAMPLE_FOREIGN_REPLAY'),ownerKey,'MINI')).status,403);
    assert(receipt0.id);
  });

  await t.test('[示例] independent connection handles concurrent CAS single winner; same key concurrent creates one receipt and no duplicate audit',async()=>{
    const port=await loopbackPort();otherOrigin='http://127.0.0.1:'+port;
    otherApp=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:AuthSessions.fixture(fixture.fork(),CONFIRM,rateKey),webOrigin:otherOrigin}});
    await otherApp.listen({port,host:'127.0.0.1'});
    const path=projects+'/'+p1;
    const two=await Promise.all([
      write('OWNER','PATCH',path,{expectedVersion:'4',name:'[示例] 并发甲'},key(),'MINI',origin),
      write('OWNER','PATCH',path,{expectedVersion:'4',name:'[示例] 并发乙'},key(),'MINI',otherOrigin),
    ]);
    assert.deepEqual(two.map(x=>x.status).sort(),[200,409]);
    assert.equal(ok(await read('OWNER',path)).item.version,'5');
    const before=await auditCounts(),sameKey=key(),body=customerBody('EXAMPLE_CONCURRENT');
    const pair=await Promise.all([write('OWNER','POST',customers,body,sameKey,'MINI',origin),write('OWNER','POST',customers,body,sameKey,'MINI',otherOrigin)]);
    assert(pair.every(x=>x.status===200));assert.equal(pair[0].data.id,pair[1].data.id);assert.deepEqual(pair.map(x=>x.data.replayed).sort(),[false,true]);
    assert.deepEqual(await auditCounts(),before.map(n=>n+1n));
  });

  await t.test('[示例] master audit and command append-only; failed audit rolls back create/idempotency; historical journal/outbox unchanged',async()=>{
    const audit=await db.read(sql`SELECT * FROM master_audit_event`),commands=await db.read(sql`SELECT * FROM master_command`);
    assert.equal(audit.length,commands.length);assert(audit.length>0);
    const auditText=JSON.stringify(audit,(_,v)=>typeof v==='bigint'?v.toString():v);
    assert(!auditText.includes('[示例]')&&!auditText.includes('EXAMPLE_C1')&&!auditText.includes('name')&&!auditText.includes('password'));
    assert(audit.every(x=>fieldBigInt(x.after_version)===fieldBigInt(x.before_version)+1n&&x.request_id.length===36));
    assert(commands.every(x=>typeof x.request_hash==='string'&&x.request_hash.length===64));
    const a=audit[0],m=commands[0];
    for(const statement of [
      sql`UPDATE master_audit_event SET changed_mask=127 WHERE id=${a.id}`,
      sql`DELETE FROM master_audit_event WHERE id=${a.id}`,
      sql`UPDATE master_command SET request_hash=${'0'.repeat(64)} WHERE audit_id=${m.audit_id}`,
      sql`DELETE FROM master_command WHERE audit_id=${m.audit_id}`,
      sql`UPDATE project SET code='EXAMPLE_REWRITE' WHERE id=${badAnchor}`,
      sql`DELETE FROM project WHERE id=${badAnchor}`,
      sql`DELETE FROM project_profile WHERE org_id=${org} AND project_id=${p1}`,
      sql`DELETE FROM customer WHERE org_id=${org} AND id=${ids.c1}`,
      sql`DELETE FROM project_customer WHERE org_id=${org} AND project_id=${p1} AND customer_id=${ids.c1}`,
      sql`UPDATE project_profile SET kind='OVERHEAD',version=version+1 WHERE org_id=${org} AND project_id=${p1}`,
      sql`UPDATE customer SET version=version+2 WHERE org_id=${org} AND id=${ids.c1}`,
      sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,version) VALUES(${org},${ids.pool},${ids.c1},'ACTIVE','2000-01-01',1)`,
      sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,version) VALUES(${org},${p1},${ids.fc},'ACTIVE','2000-01-01',1)`,
      sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,version) VALUES(${org},${badAnchor},'[示例] 错日期','BUSINESS','ACTIVE','2025-02-29',1)`,
    ])await assert.rejects(db.transaction(tx=>tx.execute(statement)));
    // Initial links require BOTH active parents even when the new link is INACTIVE.
    for(const linkStatus of ['ACTIVE','INACTIVE']){
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,version)
        VALUES(${org},${old},${ids.c1},${linkStatus},'2000-01-01',1)`)));
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,version)
        VALUES(${org},${p1},${ids.c3},${linkStatus},'2000-01-01',1)`)));
    }
    // Direct DB C0/DEL negative INSERT and UPDATE checks on both master names.
    for(const control of [0,1,9,10,13,31,127]){
      const bad='示例'+String.fromCharCode(control)+'名称';
      for(const statement of [
        sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,version) VALUES(${org},${badAnchor},${bad},'BUSINESS','ACTIVE','2000-01-01',1)`,
        sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${randomUUID()},${org},${'EXAMPLE_CTRL_'+randomUUID()},${bad},'ACTIVE',1)`,
        sql`UPDATE project_profile SET name=${bad},version=version+1 WHERE org_id=${org} AND project_id=${p1}`,
        sql`UPDATE customer SET name=${bad},version=version+1 WHERE org_id=${org} AND id=${ids.c1}`,
      ])await assert.rejects(db.transaction(tx=>tx.execute(statement)));
    }
    // Positive direct Chinese inserts/updates in a transaction explicitly rolled
    // back (never leave unaudited business records in the fixture).
    await assert.rejects(db.transaction(async tx=>{
      const newCustomer=randomUUID();
      await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,version) VALUES(${org},${badAnchor},'示例项目甲','BUSINESS','ACTIVE','2000-01-01',1)`);
      await tx.execute(sql`UPDATE project_profile SET name='示例项目乙',version=2 WHERE org_id=${org} AND project_id=${badAnchor}`);
      await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${newCustomer},${org},'EXAMPLE_CN','示例客户甲','ACTIVE',1)`);
      await tx.execute(sql`UPDATE customer SET name='示例客户乙',version=2 WHERE org_id=${org} AND id=${newCustomer}`);
      assert.equal((await tx.query(sql`SELECT name FROM project_profile WHERE project_id=${badAnchor}`))[0].name,'示例项目乙');
      assert.equal((await tx.query(sql`SELECT name FROM customer WHERE id=${newCustomer}`))[0].name,'示例客户乙');
      throw new Error('fixture positive rollback');
    }),/fixture positive rollback/);
    if(db.dialect==='sqlite'){
      for(const statement of [
        sql`INSERT OR REPLACE INTO project(id,org_id,code) VALUES(${badAnchor},${org},'EXAMPLE_UNCONFIG')`,
        sql`INSERT OR REPLACE INTO master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id) VALUES(${m.org_id},${m.actor_id},${m.operation},${m.idem_key},${m.request_hash},${m.audit_id})`,
        sql`INSERT OR REPLACE INTO project_profile(org_id,project_id,name,kind,status,valid_from,version) VALUES(${org},${p1},'[示例] 替换','BUSINESS','ACTIVE','2000-01-01',1)`,
        sql`INSERT OR REPLACE INTO customer(id,org_id,code,name,status,version) VALUES(${ids.c1},${org},'EXAMPLE_C1','[示例] 替换','ACTIVE',1)`,
        sql`INSERT OR REPLACE INTO project_customer(org_id,project_id,customer_id,status,valid_from,version) VALUES(${org},${p1},${ids.c1},'ACTIVE','2000-01-01',1)`,
        sql`INSERT OR REPLACE INTO master_audit_event(id,org_id,actor_id,request_id,operation,project_id,customer_id,project_kind,before_version,after_version,before_status,after_status,changed_mask,occurred_ms)
          VALUES(${a.id},${a.org_id},${a.actor_id},${a.request_id},${a.operation},${a.project_id},${a.customer_id},${a.project_kind},${a.before_version},${a.after_version},${a.before_status},${a.after_status},${a.changed_mask},${a.occurred_ms})`
      ])await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(statement);}));
    } else await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO master_command(org_id,actor_id,operation,idem_key,request_hash,audit_id)
      VALUES(${m.org_id},${m.actor_id},${m.operation},${m.idem_key},${m.request_hash},${m.audit_id})
      ON CONFLICT(org_id,actor_id,operation,idem_key) DO UPDATE SET request_hash=excluded.request_hash`)));
    const before=await auditCounts();
    if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`CREATE TRIGGER fixture_master_fail BEFORE INSERT ON master_audit_event BEGIN SELECT RAISE(ABORT,'fixture master audit failure'); END`));
    else await db.transaction(async tx=>{await tx.execute(sql`CREATE FUNCTION fixture_master_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture master audit failure'; END; $$`);await tx.execute(sql`CREATE TRIGGER fixture_master_fail BEFORE INSERT ON master_audit_event FOR EACH ROW EXECUTE FUNCTION fixture_master_fail()`);});
    const k=key(),body=projectBody('EXAMPLE_ROLLBACK');
    try{
      assert.equal((await write('OWNER','POST',projects,body,k,'MINI')).status,500);
      assert.equal((await db.read(sql`SELECT id FROM project WHERE org_id=${org} AND code='EXAMPLE_ROLLBACK'`)).length,0);
      assert.deepEqual(await auditCounts(),before);
    }finally{
      if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`DROP TRIGGER fixture_master_fail`));
      else await db.transaction(async tx=>{await tx.execute(sql`DROP TRIGGER fixture_master_fail ON master_audit_event`);await tx.execute(sql`DROP FUNCTION fixture_master_fail()`);});
    }
    assert.equal(ok(await write('OWNER','POST',projects,body,k,'MINI')).replayed,false);
    assert.deepEqual(await auditCounts(),before.map(n=>n+1n));
    assert.deepEqual(await historicalLedger(db),oldLedger);
  });
}

export async function runMasterUpgrade(t,fixture){
  const {db}=fixture;t.after(()=>fixture.close());
  const org=randomUUID(),project=randomUUID(),user=randomUUID(),noRole=randomUUID(),header=randomUUID();
  const before=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(before.length,3);
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EXAMPLE_MASTER_UPGRADE')`);
    await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${project},${org},'EXAMPLE_OLD')`);
    await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${user},${org},'example_master_upgrade',1),(${noRole},${org},'example_no_role',1)`);
    await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${user},'OWNER')`);
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
      VALUES(${header},${org},${project},'SALES_ORDER','EXAMPLE_HIST','DRAFT',1,${user},NULL)`);
  });
  await seedHistoricalPosting(db,org,project,user,randomUUID(),noRole);
  const oldLedger=await historicalLedger(db);assert.equal(oldLedger[0].length,1);
  const password=freshPassword();await setFixturePassword(db,CONFIRM,org,user,password);
  const svc=AuthSessions.fixture(db,CONFIRM,randomBytes(32)),input={orgCode:'EXAMPLE_MASTER_UPGRADE',login:'example_master_upgrade',password};
  const login=await svc.login('MINI',input,{requestId:randomUUID(),ip:'127.0.0.1'});assert.equal(login.kind,'ok');
  const version=await db.transaction(tx=>loadEnabledSubject(tx,org,user));
  const noRoleBefore=await db.transaction(tx=>loadEnabledSubject(tx,org,noRole));
  await fixture.migrate();
  const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(after.length,4);assert.deepEqual(after.slice(0,3),before);
  assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,org,user))).authVersion,version.authVersion+1n);
  assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,org,noRole))).authVersion,noRoleBefore.authVersion);
  await assert.rejects(svc.identity('MINI',login.token),err=>err.statusCode===401);
  const fresh=await svc.login('MINI',input,{requestId:randomUUID(),ip:'127.0.0.1'});assert.equal(fresh.kind,'ok');
  assert.equal((await svc.identity('MINI',fresh.token)).userId,user);
  assert.equal((await db.read(sql`SELECT doc_no FROM doc_header WHERE id=${header}`))[0].doc_no,'EXAMPLE_HIST');
  assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM project_profile`))[0].n),0n);
  assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM customer`))[0].n),0n);
  await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),after);
  assert.deepEqual(await historicalLedger(db),oldLedger);
}
