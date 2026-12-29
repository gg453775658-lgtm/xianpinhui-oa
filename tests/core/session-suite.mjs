import assert from 'node:assert/strict';
import { createHash,createHmac,randomBytes,randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { buildApp } from '../../apps/api/dist/app.js';
import { renderHeaderCsv } from '../../apps/api/dist/modules/core/auth-routes.js';
import { AuthSessions,ROLE_CODES,authorize,loadEnabledSubject,sql,fieldBigInt } from '../../packages/db/dist/index.js';
import { setFixturePassword } from '../../packages/db/dist/fixture.js';

const CONFIRM='ISOLATED_TEST_ONLY';
const hash=value=>createHash('sha256').update(value).digest('hex');
const freshPassword=()=>randomBytes(24).toString('base64url');
async function loopbackPort() {
  const server=createServer();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  return port;
}
function readCookies(response) {
  const lines=response.headers.getSetCookie();
  assert.equal(lines.length,2);
  const session=lines.find(x=>x.startsWith('__Host-xph_session='));
  const csrf=lines.find(x=>x.startsWith('__Host-xph_csrf='));
  for(const cookie of [session,csrf]) {
    assert(cookie&&cookie.includes('; Path=/;')&&cookie.includes('; Secure')&&cookie.includes('; SameSite=Strict')&&!cookie.toLowerCase().includes('domain='));
  }
  assert(session.includes('; HttpOnly;'));
  assert(!csrf.includes('HttpOnly'));
  const raw=session.split(';')[0].slice('__Host-xph_session='.length);
  const csrfRaw=csrf.split(';')[0].slice('__Host-xph_csrf='.length);
  assert(raw.length===43&&csrfRaw.length===43&&raw!==csrfRaw);
  return {raw,csrf:csrfRaw,cookie:session.split(';')[0]+'; '+csrf.split(';')[0]};
}

export async function runSessionSuite(t,fixture) {
  const {db}=fixture;
  let app;
  t.after(async()=>{try{if(app)await app.close();}finally{await fixture.close();}});
  const org=randomUUID(),otherOrg=randomUUID(),p1=randomUUID(),p2=randomUUID(),p3=randomUUID(),w1=randomUUID();
  const orgCode='EXAMPLE_CORE',otherCode='EXAMPLE_FOREIGN';
  const ids=Object.fromEntries([...ROLE_CODES,'FOREIGN','DISABLED','NOCREDENTIAL','SALT_A','SALT_B'].map(code=>[code,randomUUID()]));
  const pw=Object.fromEntries(Object.keys(ids).map(role=>[role,freshPassword()]));
  pw.SALT_B=pw.SALT_A;
  const records={a1:randomUUID(),a2:randomUUID(),b:randomUUID(),c:randomUUID(),purchase:randomUUID()};
  const web={},mini={};
  let now=Date.now(),origin;
  const rateKey=randomBytes(32);
  let service;
  const loginName=role=>'example_'+role.toLowerCase();
  const input=(role,password=pw[role])=>({orgCode:role==='FOREIGN'?otherCode:orgCode,login:loginName(role),password});
  const query=(kind,project,extra='')=>'?kind='+kind+'&projectId='+project+extra;
  const readPath='/api/v1/core/document-headers';
  async function request(method,path,headers={},body) {
    const req={method,headers:{...headers}};
    if(body!==undefined){req.headers['content-type']??='application/json';req.body=JSON.stringify(body);}
    const response=await fetch(origin+path,req);
    const text=await response.text();
    const data=response.headers.get('content-type')?.includes('application/json')?JSON.parse(text):null;
    assert(response.headers.get('x-request-id'));
    assert.equal(response.headers.get('cache-control'),'no-store');
    return {response,status:response.status,data,text};
  }
  const webHeaders=role=>({cookie:web[role].cookie});
  const miniHeaders=role=>({authorization:'Bearer '+mini[role]});
  async function webLogin(role,password=pw[role]) {
    const result=await request('POST','/api/v1/auth/web/login',{origin},input(role,password));
    assert.equal(result.status,200);
    assert(result.data.requestId&&typeof result.data.expiresAt==='string'&&!Object.hasOwn(result.data,'accessToken'));
    web[role]=readCookies(result.response);
    return result;
  }
  async function miniLogin(role) {
    const result=await request('POST','/api/v1/auth/mini/login',{},input(role));
    assert.equal(result.status,200);
    assert(typeof result.data.accessToken==='string'&&result.data.accessToken.length===43);
    assert.equal(result.response.headers.getSetCookie().length,0);
    mini[role]=result.data.accessToken;
    return result;
  }
  async function verifyWeb(role) {
    const result=await request('GET','/api/v1/auth/web/me',webHeaders(role));
    assert.equal(result.status,200);
    assert.equal(result.data.userId,ids[role]);
    assert.equal(result.data.orgId,role==='FOREIGN'?otherOrg:org);
    assert.deepEqual(result.data.roles,[role==='FOREIGN'?'OWNER':role]);
  }

  await t.test('[示例] actual session migration has no default credentials, sessions, audit or seed; isolate bootstrap',async()=>{
    for(const q of [
      sql`SELECT COUNT(*) AS n FROM employee_credential`,sql`SELECT COUNT(*) AS n FROM auth_session`,
      sql`SELECT COUNT(*) AS n FROM auth_audit_event`,sql`SELECT COUNT(*) AS n FROM login_rate_bucket`
    ]) assert.equal(fieldBigInt((await db.read(q))[0].n),0n);
    await db.transaction(async tx=>{
      for(const [o,code] of [[org,orgCode],[otherOrg,otherCode]]) await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${o},${code})`);
      for(const [id,o,code] of [[p1,org,'EXAMPLE_P1'],[p2,org,'EXAMPLE_P2'],[p3,otherOrg,'EXAMPLE_P3']]) await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${id},${o},${code})`);
      await tx.execute(sql`INSERT INTO warehouse(id,org_id,code) VALUES(${w1},${org},'EXAMPLE_W1')`);
      for(const [role,id] of Object.entries(ids)) {
        const o=role==='FOREIGN'?otherOrg:org;
        await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${id},${o},${loginName(role)},${role==='DISABLED'?0:1})`);
        if(ROLE_CODES.includes(role)||role==='FOREIGN') {
          const code=role==='FOREIGN'?'OWNER':role;
          await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${id},${code})`);
          if(code!=='OWNER') {
            await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${id},${code},${p1})`);
            await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${o},${id},${code},${w1})`);
          }
        }
      }
      for(const [id,o,p,kind,actor,no] of [
        [records.a1,org,p1,'SALES_ORDER',ids.SALESPERSON,'EXAMPLE_A1'],
        [records.a2,org,p1,'SALES_ORDER',ids.SALESPERSON,'EXAMPLE_A2'],
        [records.b,org,p2,'SALES_ORDER',ids.OWNER,'EXAMPLE_B'],
        [records.c,otherOrg,p3,'SALES_ORDER',ids.FOREIGN,'EXAMPLE_C'],
        [records.purchase,org,p1,'PURCHASE_ORDER',ids.PURCHASER,'EXAMPLE_PO'],
      ]) await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
        VALUES(${id},${o},${p},${kind},${no},'DRAFT',1,${actor},NULL)`);
    });
    await assert.rejects(setFixturePassword(db,'NOT_AUTHORIZED',org,ids.OWNER,pw.OWNER));
    await assert.rejects(setFixturePassword(db,CONFIRM,org,ids.OWNER,'short'));
    for(const role of Object.keys(ids).filter(x=>x!=='NOCREDENTIAL')) await setFixturePassword(db,CONFIRM,role==='FOREIGN'?otherOrg:org,ids[role],pw[role]);
    const salted=await db.read(sql`SELECT salt_hex,digest_hex,algorithm FROM employee_credential WHERE user_id IN (${ids.SALT_A},${ids.SALT_B})`);
    assert.equal(salted.length,2);
    assert(salted.every(x=>x.algorithm==='scrypt-v1'&&x.salt_hex.length===32&&x.digest_hex.length===64));
    assert(salted[0].salt_hex!==salted[1].salt_hex&&salted[0].digest_hex!==salted[1].digest_hex);
    const stored=JSON.stringify(await db.read(sql`SELECT salt_hex,digest_hex FROM employee_credential`));
    for(const password of Object.values(pw)) assert(!stored.includes(password));
    service=AuthSessions.fixture(db,CONFIRM,rateKey,()=>now);
    assert.throws(()=>AuthSessions.fixture(db,'WRONG',rateKey));
    assert.throws(()=>AuthSessions.fixture({},CONFIRM,rateKey));
    const defaultApp=buildApp();
    try {assert.equal((await defaultApp.inject({method:'POST',url:'/api/v1/auth/web/login',payload:input('OWNER')})).statusCode,404);} finally {await defaultApp.close();}
    assert.throws(()=>buildApp({fixtureAuth:{confirm:'WRONG',sessions:service,webOrigin:'http://127.0.0.1:8123'}}));
    assert.throws(()=>buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:'https://example.invalid'}}));
    const port=await loopbackPort();origin='http://127.0.0.1:'+port;
    app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin}});
    await app.listen({host:'127.0.0.1',port});
  });

  await t.test('[示例] six independent Web accounts really log in via loopback HTTP; secure host-only cookies and live role checks',async()=>{
    for(const role of [...ROLE_CODES,'FOREIGN']) {await webLogin(role);await verifyWeb(role);}
    const roleRequests=[
      ['OWNER',{action:'staff.read',orgId:org}],
      ['FINANCE',{action:'project.ledger.read',orgId:org,projectIds:[p1]}],
      ['ADMIN',{action:'staff.maintain',orgId:org}],
      ['WAREHOUSE',{action:'receipt.record',orgId:org,projectIds:[p1],warehouseIds:[w1]}],
      ['PURCHASER',{action:'purchase.create',orgId:org,projectIds:[p1]}],
      ['SALESPERSON',{action:'sales.create',orgId:org,projectIds:[p1]}],
    ];
    for(const [role,req] of roleRequests) await service.withReadSession('WEB',web[role].raw,async(tx,subject)=>{
      assert(await authorize(tx,subject,req));
      assert.equal(await authorize(tx,{...subject},req),null);
      assert.equal(await authorize(tx,subject,{...req,projectIds:new Array(1)}),null);
    });
    const row=(await db.read(sql`SELECT token_hash,csrf_hash FROM auth_session WHERE token_hash=${hash(web.OWNER.raw)}`))[0];
    assert(row&&row.token_hash===hash(web.OWNER.raw)&&row.csrf_hash===hash(web.OWNER.csrf));
    assert(!JSON.stringify(row).includes(web.OWNER.raw)&&!JSON.stringify(row).includes(web.OWNER.csrf));
  });

  await t.test('[示例] Web login same Origin + JSON; strict body and mixed-channel refusal; logout requires bound CSRF',async()=>{
    const ownerInput=input('OWNER');
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin:'https://example.invalid'},ownerInput)).status,403);
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin,'content-type':'text/plain'},ownerInput)).status,415);
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin},{...ownerInput,role:'OWNER'})).status,400);
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin},{...ownerInput,password:'x'.repeat(257)})).status,400);
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin,authorization:'Bearer '+web.OWNER.raw},ownerInput)).status,401);
    const target='/api/v1/auth/web/logout',h=webHeaders('ADMIN');
    assert.equal((await request('POST',target,{...h,origin},{})).status,403);
    assert.equal((await request('POST',target,{...h,origin,'x-csrf-token':web.OWNER.csrf},{})).status,403);
    // Matching attacker-supplied header+cookie are not sufficient: server hash must match this session.
    const forged='__Host-xph_session='+web.ADMIN.raw+'; __Host-xph_csrf='+web.OWNER.csrf;
    assert.equal((await request('POST',target,{cookie:forged,origin,'x-csrf-token':web.OWNER.csrf},{})).status,403);
    assert.equal((await request('POST',target,{...h,origin:'https://example.invalid','x-csrf-token':web.ADMIN.csrf},{})).status,403);
    await verifyWeb('ADMIN');
    const ok=await request('POST',target,{...h,origin,'x-csrf-token':web.ADMIN.csrf},{});
    assert.equal(ok.status,200);assert(ok.response.headers.getSetCookie().every(v=>v.includes('Max-Age=0')));
    assert.equal((await request('GET','/api/v1/auth/web/me',h)).status,401);
  });

  await t.test('[示例] scoped detail, filtered pagination/count and bounded CSV via actual Web/Mini HTTP, private 404 equality',async()=>{
    const sales=webHeaders('SALESPERSON');
    let result=await request('GET',readPath+query('SALES_ORDER',p1,'&limit=1'),sales);
    assert.equal(result.status,200);assert.equal(result.data.total,'2');assert.equal(result.data.items.length,1);
    const first=result.data.items[0].id;
    result=await request('GET',readPath+query('SALES_ORDER',p1,'&limit=1&after='+first),sales);
    assert.equal(result.data.total,'2');assert.deepEqual([first,result.data.items[0].id],[records.a1,records.a2].sort());
    const inaccessible=[];
    for(const id of [records.b,records.c,records.purchase,randomUUID()]) {
      const r=await request('GET',readPath+'/'+id,sales);
      assert.equal(r.status,404);inaccessible.push([r.data.code,r.data.message]);
    }
    assert(inaccessible.every(x=>x[0]===inaccessible[0][0]&&x[1]===inaccessible[0][1]));
    assert.equal((await request('GET',readPath+'/'+records.a1,sales)).data.item.id,records.a1);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p2),sales)).status,403);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p3),sales)).status,403);
    assert.equal((await request('GET',readPath+query('PURCHASE_ORDER',p1),sales)).status,403);
    assert.equal((await request('GET',readPath+query('PURCHASE_ORDER',p1),webHeaders('PURCHASER'))).status,200);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p2),webHeaders('OWNER'))).data.total,'1');
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p3),webHeaders('OWNER'))).status,403);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p1,'&limit=201'),sales)).status,400);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p1,'&orgId='+otherOrg),sales)).status,400);
    const exported=await request('GET',readPath+'/export'+query('SALES_ORDER',p1,'&limit=2'),sales);
    assert.equal(exported.status,200);
    assert.equal(exported.response.headers.get('content-disposition'),'attachment; filename="document-headers.csv"');
    assert(exported.response.headers.get('content-type').startsWith('text/csv'));
    assert(exported.text.startsWith('id,projectId,docNo,status,version\r\n'));
    assert(exported.text.includes(records.a1)&&exported.text.includes(records.a2)&&!exported.text.includes(records.b)&&!exported.text.includes(records.c));
    assert.equal((await request('GET',readPath+'/export'+query('SALES_ORDER',p2),sales)).status,403);
    assert.equal((await request('GET',readPath+'/export'+query('SALES_ORDER',p3),sales)).status,403);
    assert.equal((await request('GET',readPath+'/export'+query('SALES_ORDER',p1),webHeaders('WAREHOUSE'))).status,403);
    const literal=renderHeaderCsv([{id:'id',projectId:'p',docNo:'=1+1',status:' @sample"literal',version:'1'}]);
    assert(literal.includes('"\'=1+1"')&&literal.includes('"\' @sample""literal"'));
    assert.throws(()=>renderHeaderCsv([{id:'id',projectId:'p',docNo:'D',status:'DRAFT',version:'=1+1'}]));
    await miniLogin('SALESPERSON');
    const miniRows=await request('GET',readPath+query('SALES_ORDER',p1),miniHeaders('SALESPERSON'));
    assert.equal(miniRows.status,200);assert.equal(miniRows.data.total,'2');
    assert.equal((await request('GET',readPath+'/export'+query('SALES_ORDER',p2),miniHeaders('SALESPERSON'))).status,403);
  });

  await t.test('[示例] Mini bearer-only, old-token replay rejected, concurrent rotate one winner, short absolute/local expiry',async()=>{
    const old=mini.SALESPERSON;
    assert.equal((await request('GET','/api/v1/auth/mini/me',miniHeaders('SALESPERSON'))).status,200);
    assert.equal((await request('GET','/api/v1/auth/web/me',miniHeaders('SALESPERSON'))).status,401);
    assert.equal((await request('GET','/api/v1/auth/mini/me',webHeaders('SALESPERSON'))).status,401);
    assert.equal((await request('GET',readPath+query('SALES_ORDER',p1),{...miniHeaders('SALESPERSON'),...webHeaders('SALESPERSON')})).status,401);
    const target='/api/v1/auth/mini/rotate';
    assert.equal((await request('POST',target,{...miniHeaders('SALESPERSON'),'x-csrf-token':web.SALESPERSON.csrf},{})).status,403);
    const attempts=await Promise.all([request('POST',target,miniHeaders('SALESPERSON'),{}),request('POST',target,miniHeaders('SALESPERSON'),{})]);
    assert.deepEqual(attempts.map(x=>x.status).sort(),[200,401]);
    mini.SALESPERSON=attempts.find(x=>x.status===200).data.accessToken;
    assert(mini.SALESPERSON!==old);
    assert.equal((await request('GET','/api/v1/auth/mini/me',{authorization:'Bearer '+old})).status,401);
    assert.equal((await request('GET','/api/v1/auth/mini/me',miniHeaders('SALESPERSON'))).status,200);
    const row=(await db.read(sql`SELECT token_hash,csrf_hash,created_ms,expires_ms,absolute_expires_ms FROM auth_session WHERE token_hash=${hash(mini.SALESPERSON)}`))[0];
    assert.equal(row.csrf_hash,null);assert.equal(fieldBigInt(row.absolute_expires_ms)-fieldBigInt(row.created_ms),28800000n);
    assert.equal(fieldBigInt(row.expires_ms)-BigInt(now),900000n);
    now+=900001;
    assert.equal((await request('GET','/api/v1/auth/mini/me',miniHeaders('SALESPERSON'))).status,401);
    assert.equal((await request('POST',target,miniHeaders('SALESPERSON'),{})).status,401);
    await miniLogin('PURCHASER');
    const logout=await request('POST','/api/v1/auth/mini/logout',miniHeaders('PURCHASER'),{});
    assert.equal(logout.status,200);
    assert.equal((await request('GET','/api/v1/auth/mini/me',miniHeaders('PURCHASER'))).status,401);
  });

  await t.test('[示例] revocation after role scope change, disable/re-enable and password reset blocks both channels immediately',async()=>{
    await miniLogin('WAREHOUSE');
    const oldWeb=webHeaders('WAREHOUSE'),oldMini=miniHeaders('WAREHOUSE');
    await fixture.fork().transaction(tx=>tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${org} AND user_id=${ids.WAREHOUSE} AND role_code='WAREHOUSE' AND warehouse_id=${w1}`));
    assert.equal((await request('GET','/api/v1/auth/web/me',oldWeb)).status,401);
    assert.equal((await request('GET','/api/v1/auth/mini/me',oldMini)).status,401);
    await webLogin('WAREHOUSE');
    await service.withReadSession('WEB',web.WAREHOUSE.raw,async(tx,sub)=>{
      assert.equal(await authorize(tx,sub,{action:'receipt.record',orgId:org,projectIds:[p1],warehouseIds:[w1]}),null);
    });
    await miniLogin('SALESPERSON');
    const beforeWeb=webHeaders('SALESPERSON'),beforeMini=miniHeaders('SALESPERSON');
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${org} AND id=${ids.SALESPERSON}`));
    assert.equal((await request('GET','/api/v1/auth/web/me',beforeWeb)).status,401);
    assert.equal((await request('GET','/api/v1/auth/mini/me',beforeMini)).status,401);
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${org} AND id=${ids.SALESPERSON}`));
    assert.equal((await request('GET','/api/v1/auth/web/me',beforeWeb)).status,401);
    await webLogin('SALESPERSON');
    const finance=webHeaders('FINANCE');
    pw.FINANCE=freshPassword();await setFixturePassword(db,CONFIRM,org,ids.FINANCE,pw.FINANCE);
    assert.equal((await request('GET','/api/v1/auth/web/me',finance)).status,401);
    await webLogin('FINANCE');
  });

  await t.test('[示例] unknown organisation/employee, missing credential, wrong password and disabled account have same generic rejection; durable account rate',async()=>{
    now+=300001;
    const cases=[
      {orgCode:'EXAMPLE_UNKNOWN',login:'example_no_such',password:freshPassword()},
      {orgCode,login:'example_no_such',password:freshPassword()},
      input('NOCREDENTIAL'),input('DISABLED'),input('OWNER',freshPassword()),
    ];
    const replies=[];
    for(const payload of cases) {
      const result=await request('POST','/api/v1/auth/web/login',{origin},payload);
      assert.equal(result.status,401);assert.equal(result.response.headers.getSetCookie().length,0);
      replies.push([result.data.code,result.data.message]);
    }
    assert(replies.every(x=>x[0]===replies[0][0]&&x[1]===replies[0][1]));
    now+=300001;
    const nonexistent={orgCode,login:'example_rate_unknown',password:freshPassword()};
    for(let i=0;i<5;i++) assert.equal((await request('POST','/api/v1/auth/web/login',{origin,'x-forwarded-for':'192.0.2.'+(i+1)},nonexistent)).status,401);
    const limited=await request('POST','/api/v1/auth/mini/login',{},nonexistent);
    assert.equal(limited.status,429);assert.equal(limited.response.headers.get('retry-after'),'300');
    now+=300001;
    for(let i=0;i<5;i++) assert.equal((await request('POST','/api/v1/auth/mini/login',{},input('OWNER',freshPassword()))).status,401);
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin},input('OWNER'))).status,429);
    now+=300001;await webLogin('OWNER');
  });

  await t.test('[示例] shared durable limiter concurrent separate handles, IP/global caps and untrusted forwarded-IP rejected',async()=>{
    now+=300001;
    const other=AuthSessions.fixture(fixture.fork(),CONFIRM,rateKey,()=>now);
    const payload={orgCode,login:'example_concurrent_unknown',password:freshPassword()};
    const attempts=await Promise.all(Array.from({length:6},(_,i)=>(i%2?service:other).login('MINI',payload,{requestId:randomUUID(),ip:'127.0.0.1'})));
    assert.equal(attempts.filter(x=>x.kind==='invalid').length,5);
    assert.equal(attempts.filter(x=>x.kind==='limited').length,1);
    const window=BigInt(now)-BigInt(now)%300000n;
    const bucket=(kind,value)=>createHmac('sha256',rateKey).update(kind+'\0'+value).digest('hex');
    await db.transaction(tx=>tx.execute(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported) VALUES('IP',${bucket('IP','127.0.0.1')},${window},30,0)
      ON CONFLICT(kind,key_hash) DO UPDATE SET window_start=excluded.window_start,hits=30,reported=0`));
    assert.equal((await request('POST','/api/v1/auth/web/login',{origin,'x-forwarded-for':'192.0.2.55'},input('OWNER'))).status,429);
    now+=300001;
    const next=BigInt(now)-BigInt(now)%300000n;
    await db.transaction(tx=>tx.execute(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported) VALUES('GLOBAL',${bucket('GLOBAL','all')},${next},120,0)
      ON CONFLICT(kind,key_hash) DO UPDATE SET window_start=excluded.window_start,hits=120,reported=0`));
    assert.equal((await request('POST','/api/v1/auth/mini/login',{},input('OWNER'))).status,429);
    now+=300001;await webLogin('OWNER');
  });

  await t.test('[示例] owner-only bounded same-company append-only security audit; no credentials/token/IP; session and audit hard guards',async()=>{
    const result=await request('GET','/api/v1/core/security-audit?limit=200',webHeaders('OWNER'));
    assert.equal(result.status,200);assert(result.data.items.length>0&&result.data.items.length<=200);
    assert(result.data.items.every(x=>x.orgId===org&&x.actorId!==ids.FOREIGN));
    assert(result.data.items.some(x=>x.eventCode==='DOCUMENT_HEADERS_EXPORTED'&&x.scopeProjectId===p1&&x.actorId===ids.SALESPERSON));
    assert(result.data.items.some(x=>x.eventCode==='LOGIN_REJECTED'&&x.actorId===null));
    assert(result.data.items.some(x=>x.eventCode==='SESSION_ROTATED'));
    for(const value of [...Object.values(pw),...Object.values(web).flatMap(x=>[x.raw,x.csrf]),...Object.values(mini)]) assert(!result.text.includes(value));
    assert(!result.text.includes('127.0.0.1')&&!result.text.includes('token_hash')&&!result.text.includes('salt_hex')&&!result.text.includes('digest_hex'));
    assert.equal((await request('GET','/api/v1/core/security-audit',webHeaders('FINANCE'))).status,403);
    assert.equal((await request('GET','/api/v1/core/security-audit?limit=201',webHeaders('OWNER'))).status,400);
    const firstPage=await request('GET','/api/v1/core/security-audit?limit=2',webHeaders('OWNER'));
    assert.equal(firstPage.data.items.length,2);assert(firstPage.data.nextCursor);
    const secondPage=await request('GET','/api/v1/core/security-audit?limit=2&cursor='+firstPage.data.nextCursor,webHeaders('OWNER'));
    assert.equal(secondPage.status,200);assert(secondPage.data.items.every(x=>x.orgId===org&&!firstPage.data.items.some(y=>y.id===x.id)));
    assert.equal((await request('GET','/api/v1/core/security-audit?cursor=invalid',webHeaders('OWNER'))).status,400);
    const foreignSlice=await request('GET','/api/v1/core/security-audit?cursor='+firstPage.data.nextCursor,webHeaders('FOREIGN'));
    assert.equal(foreignSlice.status,200);assert(foreignSlice.data.items.every(x=>x.orgId===otherOrg));
    const foreign=await request('GET','/api/v1/core/security-audit',webHeaders('FOREIGN'));
    assert.equal(foreign.status,200);assert(foreign.data.items.length>0&&foreign.data.items.every(x=>x.orgId===otherOrg&&x.actorId===ids.FOREIGN));
    const audit=(await db.read(sql`SELECT id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms FROM auth_audit_event ORDER BY occurred_ms LIMIT 1`))[0];
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE auth_audit_event SET outcome='REJECTED' WHERE id=${audit.id}`)));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM auth_audit_event WHERE id=${audit.id}`)));
    const revoked=(await db.read(sql`SELECT id,org_id,user_id,channel,auth_version,token_hash,csrf_hash,created_ms,expires_ms,absolute_expires_ms,revoked_ms FROM auth_session WHERE revoked_ms IS NOT NULL LIMIT 1`))[0];
    assert(revoked);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`UPDATE auth_session SET revoked_ms=NULL WHERE id=${revoked.id}`)));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`DELETE FROM auth_session WHERE id=${revoked.id}`)));
    if(db.dialect==='sqlite') {
      await assert.rejects(db.transaction(async tx=>{
        await tx.execute(sql`PRAGMA recursive_triggers=OFF`);
        await tx.execute(sql`INSERT OR REPLACE INTO auth_audit_event(id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms)
          VALUES(${audit.id},${audit.org_id},${audit.actor_id},${audit.project_id},${audit.request_id},${audit.channel},${audit.event_code},${audit.outcome},${audit.before_state},${audit.after_state},${audit.occurred_ms})`);
      }));
      await assert.rejects(db.transaction(async tx=>{
        await tx.execute(sql`PRAGMA recursive_triggers=OFF`);
        await tx.execute(sql`INSERT OR REPLACE INTO auth_session(id,org_id,user_id,channel,auth_version,token_hash,csrf_hash,created_ms,expires_ms,absolute_expires_ms,revoked_ms)
          VALUES(${revoked.id},${revoked.org_id},${revoked.user_id},${revoked.channel},${revoked.auth_version},${revoked.token_hash},${revoked.csrf_hash},${revoked.created_ms},${revoked.expires_ms},${revoked.absolute_expires_ms},NULL)`);
      }));
    } else {
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO auth_audit_event(id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms)
        VALUES(${audit.id},${audit.org_id},${audit.actor_id},${audit.project_id},${audit.request_id},${audit.channel},${audit.event_code},${audit.outcome},${audit.before_state},${audit.after_state},${audit.occurred_ms})
        ON CONFLICT(id) DO UPDATE SET outcome=excluded.outcome`)));
    }
    assert((await db.read(sql`SELECT revoked_ms FROM auth_session WHERE id=${revoked.id}`))[0].revoked_ms!==null);
  });
  await t.test('[示例] Mini rolling rotation is capped at immutable absolute lifetime',async()=>{
    now+=300001;
    await miniLogin('OWNER');
    const start=now,absolute=start+28800000;
    for(let i=0;i<34;i++) {
      now+=14*60*1000;
      const r=await request('POST','/api/v1/auth/mini/rotate',miniHeaders('OWNER'),{});
      assert.equal(r.status,200);
      mini.OWNER=r.data.accessToken;
      assert.equal(Date.parse(r.data.expiresAt),Math.min(now+900000,absolute));
    }
    const current=(await db.read(sql`SELECT expires_ms,absolute_expires_ms FROM auth_session WHERE token_hash=${hash(mini.OWNER)}`))[0];
    assert.equal(fieldBigInt(current.expires_ms),BigInt(absolute));
    assert.equal(fieldBigInt(current.absolute_expires_ms),BigInt(absolute));
    now=absolute;
    assert.equal((await request('GET','/api/v1/auth/mini/me',miniHeaders('OWNER'))).status,401);
    assert.equal((await request('POST','/api/v1/auth/mini/rotate',miniHeaders('OWNER'),{})).status,401);
  });

}

/** Same old database is populated, then the actual third Prisma migration is applied. */
export async function runSessionUpgrade(t,fixture) {
  const {db}=fixture;t.after(()=>fixture.close());
  const org=randomUUID(),project=randomUUID(),user=randomUUID(),document=randomUUID();
  const before=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(before.length,2);
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},'EXAMPLE_UPGRADE')`);
    await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${project},${org},'EXAMPLE_PROJECT')`);
    await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${user},${org},'example_upgrade',1)`);
    await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${user},'SALESPERSON')`);
    await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${user},'SALESPERSON',${project})`);
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
      VALUES(${document},${org},${project},'SALES_ORDER','EXAMPLE_OLD_DOC','DRAFT',1,${user},NULL)`);
  });
  const subject=await db.transaction(tx=>loadEnabledSubject(tx,org,user));
  await fixture.migrate({throughSession:true});
  const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(after.length,3);assert.deepEqual(after.slice(0,2),before);
  const fresh=await db.transaction(tx=>loadEnabledSubject(tx,org,user));
  assert.equal(fresh.authVersion,subject.authVersion);
  assert(await db.transaction(tx=>authorize(tx,fresh,{orgId:org,action:'sales.read',projectIds:[project]})));
  assert.equal((await db.read(sql`SELECT doc_no FROM doc_header WHERE id=${document}`))[0].doc_no,'EXAMPLE_OLD_DOC');
  assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM auth_session`))[0].n),0n);
  await fixture.migrate({throughSession:true});assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),after);
}

// Fixed, independently migrated disposable fixtures; never loop until green.
const RATE_WINDOW=300000n;
const syntheticWindow=()=>Number((BigInt(Date.now())/RATE_WINDOW)*RATE_WINDOW);
const rateHash=(key,kind,value)=>createHmac('sha256',key).update(kind+'\0'+value).digest('hex');
const ratePayload=(login='example_unknown')=>({orgCode:'EXAMPLE_RATE',login,password:freshPassword()});
const accountKey=payload=>payload.orgCode+'\0'+payload.login;
const requestContext=(ip='127.0.0.1')=>({requestId:randomUUID(),ip});
async function bucketState(db,key,kind,value) {
  const row=(await db.read(sql`SELECT window_start,hits,reported FROM login_rate_bucket WHERE kind=${kind} AND key_hash=${rateHash(key,kind,value)}`))[0];
  return row?{window:fieldBigInt(row.window_start),hits:fieldBigInt(row.hits),reported:fieldBigInt(row.reported)}:null;
}
async function assertBucket(db,key,kind,value,window,hits,reported=0) {
  assert.deepEqual(await bucketState(db,key,kind,value),{window:BigInt(window),hits:BigInt(hits),reported:BigInt(reported)});
}
async function seedBucket(db,key,kind,value,window,hits,reported=0) {
  await db.transaction(tx=>tx.execute(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported)
    VALUES(${kind},${rateHash(key,kind,value)},${BigInt(window)},${hits},${reported})
    ON CONFLICT(kind,key_hash) DO UPDATE SET window_start=excluded.window_start,hits=excluded.hits,reported=excluded.reported`));
}
async function countSessions(db) {
  return fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM auth_session`))[0].n);
}
async function auditRows(db) {
  return db.read(sql`SELECT request_id,channel,event_code,outcome,org_id,actor_id,occurred_ms FROM auth_audit_event ORDER BY request_id`);
}
async function assertSixReservations(db,key,window,payload,requests) {
  assert.equal(new Set(requests.map(r=>r.requestId)).size,6);
  assert.equal(requests.filter(r=>r.kind==='invalid').length,5);
  assert.equal(requests.filter(r=>r.kind==='limited').length,1);
  const rows=await auditRows(db);
  assert.equal(rows.length,6);
  for(const request of requests) {
    const row=rows.find(r=>r.request_id===request.requestId);
    assert(row);
    assert.equal(row.event_code,request.kind==='limited'?'LOGIN_LIMITED':'LOGIN_REJECTED');
    assert.equal(row.outcome,request.kind==='limited'?'THROTTLED':'REJECTED');
    assert.equal(row.channel,request.channel);
    assert.equal(row.org_id,null);assert.equal(row.actor_id,null);
    assert.equal(fieldBigInt(row.occurred_ms),BigInt(window));
  }
  assert.equal((await db.read(sql`SELECT kind FROM login_rate_bucket`)).length,3);
  await assertBucket(db,key,'GLOBAL','all',window,6);
  await assertBucket(db,key,'IP','127.0.0.1',window,6);
  await assertBucket(db,key,'ACCOUNT',accountKey(payload),window,5,1);
  assert.equal(await countSessions(db),0n);
}
async function rateHttpApp(service) {
  const port=await loopbackPort(),origin='http://127.0.0.1:'+port;
  const app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin}});
  try {await app.listen({host:'127.0.0.1',port});}
  catch(error){await app.close();throw error;}
  return {app,origin};
}
async function rateHttpLogin(endpoint,payload,channel='MINI') {
  const response=await fetch(endpoint.origin+'/api/v1/auth/'+channel.toLowerCase()+'/login',{
    method:'POST',headers:{'content-type':'application/json',...(channel==='WEB'?{origin:endpoint.origin}:{})},body:JSON.stringify(payload),
  });
  const body=await response.json();
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(body.requestId,response.headers.get('x-request-id'));
  assert.equal(response.headers.getSetCookie().length,0);assert(!Object.hasOwn(body,'accessToken'));
  const status=response.status;
  assert.equal(body.code,status===401?'UNAUTHENTICATED':status===429?'RATE_LIMITED':'INTERNAL_ERROR');
  assert.equal(response.headers.get('retry-after'),status===429?'300':null);
  return {status,requestId:body.requestId,channel,kind:status===401?'invalid':status===429?'limited':'error'};
}
async function stressRateRound(fixture,useHttp) {
  const {db}=fixture,key=randomBytes(32),window=syntheticWindow(),payload=ratePayload(),apps=[];
  const services=[AuthSessions.fixture(db,CONFIRM,key,()=>window),AuthSessions.fixture(fixture.fork(),CONFIRM,key,()=>window)];
  try {
    assert.equal((await auditRows(db)).length,0);assert.equal((await db.read(sql`SELECT kind FROM login_rate_bucket`)).length,0);
    let requests;
    if(useHttp) {
      for(const service of services)apps.push(await rateHttpApp(service));
      requests=await Promise.all(Array.from({length:6},(_,i)=>rateHttpLogin(apps[i%2],payload,i%2?'MINI':'WEB')));
      assert.deepEqual(requests.map(r=>r.status).sort(),[401,401,401,401,401,429]);
    } else {
      const contexts=Array.from({length:6},()=>requestContext());
      requests=await Promise.all(contexts.map(async(ctx,i)=>{
        const result=await services[i%2].login('MINI',payload,ctx);
        assert(!Object.hasOwn(result,'token'));
        return {kind:result.kind,requestId:ctx.requestId,channel:'MINI'};
      }));
    }
    await assertSixReservations(db,key,window,payload,requests);
    const repeated=useHttp?await rateHttpLogin(apps[0],payload,'WEB'):await services[0].login('MINI',payload,requestContext());
    assert.equal(repeated.kind,'limited');
    assert.equal((await auditRows(db)).length,6);
    await assertBucket(db,key,'GLOBAL','all',window,7);
    await assertBucket(db,key,'IP','127.0.0.1',window,7);
    await assertBucket(db,key,'ACCOUNT',accountKey(payload),window,5,1);
    assert.equal(await countSessions(db),0n);
  } finally {for(const {app} of apps)await app.close();await fixture.close();}
}

export async function runLoginRateHardening(t,createFixture) {
  for(let round=1;round<=20;round++) {
    await t.test(`[示例] fixed cross-handle direct login round ${round}/20, fresh database, 5 rejected + 1 limited`,async()=>stressRateRound(await createFixture(),false));
  }
  for(let round=1;round<=2;round++) {
    await t.test(`[示例] fixed real HTTP two-app Web/Mini round ${round}/2, fresh database, five 401 + one 429`,async()=>stressRateRound(await createFixture(),true));
  }
  await t.test('[示例] mixed IP/account limits, each exact threshold, partial charging, window rollover and late-window audit isolation',async st=>{
    const fixture=await createFixture();st.after(()=>fixture.close());
    const {db}=fixture,key=randomBytes(32);let now=syntheticWindow();
    const services=[AuthSessions.fixture(db,CONFIRM,key,()=>now),AuthSessions.fixture(fixture.fork(),CONFIRM,key,()=>now)];
    const submit=async(payload,ip,expected,instance=0)=>{
      const ctx=requestContext(ip),result=await services[instance].login('MINI',payload,ctx);
      assert.equal(result.kind,expected);assert(!Object.hasOwn(result,'token'));
      return ctx.requestId;
    };
    const a=ratePayload('example_account_a'),b=ratePayload('example_account_b'),c=ratePayload('example_account_c');
    const ips=Array.from({length:6},(_,i)=>'192.0.2.'+(i+1));
    // Same account, distinct IPs: the account bucket still caps at five.
    for(let i=0;i<5;i++) await submit(a,ips[i],'invalid',i%2);
    const limitedAccount=await submit(a,ips[5],'limited',1);
    await assertBucket(db,key,'ACCOUNT',accountKey(a),now,5,1);
    await assertBucket(db,key,'GLOBAL','all',now,6);
    for(const ip of ips) await assertBucket(db,key,'IP',ip,now,1);
    // Distinct account and IP share GLOBAL. Another account at the same IP remains permissible.
    await submit(b,ips[5],'invalid');
    await assertBucket(db,key,'GLOBAL','all',now,7);await assertBucket(db,key,'IP',ips[5],now,2);
    await assertBucket(db,key,'ACCOUNT',accountKey(b),now,1);
    assert.equal((await auditRows(db)).find(r=>r.request_id===limitedAccount).event_code,'LOGIN_LIMITED');
    const first=now;
    now+=Number(RATE_WINDOW);
    // Set exactly one remaining IP allowance, then genuinely consume it on the first request.
    await seedBucket(db,key,'IP',ips[0],now,29);
    await submit(a,ips[0],'invalid');
    const limitedIp=await submit(c,ips[0],'limited',1);
    await assertBucket(db,key,'IP',ips[0],now,30,1);await assertBucket(db,key,'GLOBAL','all',now,2);
    await assertBucket(db,key,'ACCOUNT',accountKey(a),now,1);assert.equal(await bucketState(db,key,'ACCOUNT',accountKey(c)),null);
    await submit(b,ips[1],'invalid');
    await assertBucket(db,key,'GLOBAL','all',now,3);
    assert.equal((await auditRows(db)).find(r=>r.request_id===limitedIp).event_code,'LOGIN_LIMITED');
    // Keep preceding window until the subsequent window; expire only older buckets.
    assert.equal((await bucketState(db,key,'IP',ips[2])).window,BigInt(first));
    now+=Number(RATE_WINDOW);
    await seedBucket(db,key,'GLOBAL','all',now,119);
    await submit(a,ips[0],'invalid');
    const globalWindow=now;
    await assertBucket(db,key,'GLOBAL','all',globalWindow,120);
    assert.equal(await bucketState(db,key,'IP',ips[2]),null);
    // A delayed request from an earlier clock window sees the newer exhausted row, but cannot mark it reported.
    now-=Number(RATE_WINDOW);
    const late=await submit(b,ips[2],'limited',1);
    assert.equal((await auditRows(db)).some(r=>r.request_id===late),false);
    await assertBucket(db,key,'GLOBAL','all',globalWindow,120,0);
    now=globalWindow;
    const limitedGlobal=await submit(c,ips[3],'limited');
    await assertBucket(db,key,'GLOBAL','all',globalWindow,120,1);
    assert.equal(await bucketState(db,key,'IP',ips[3]),null);assert.equal(await bucketState(db,key,'ACCOUNT',accountKey(c)),null);
    const repeated=await submit(c,ips[4],'limited',1);
    const audits=await auditRows(db);
    assert.equal(audits.filter(r=>r.event_code==='LOGIN_LIMITED').length,3);
    assert.equal(audits.find(r=>r.request_id===limitedGlobal).event_code,'LOGIN_LIMITED');
    assert(!audits.some(r=>r.request_id===repeated));
    now+=Number(RATE_WINDOW);
    await submit(a,ips[0],'invalid',1);
    await assertBucket(db,key,'GLOBAL','all',now,1,0);
    await assertBucket(db,key,'IP',ips[0],now,1,0);
    await assertBucket(db,key,'ACCOUNT',accountKey(a),now,1,0);
    assert.equal(await countSessions(db),0n);
  });
  await t.test('[示例] actual preflight DB failure rolls back reserved quotas, propagates errors, HTTP 500 not false 401/429 or session',async st=>{
    const fixture=await createFixture();st.after(()=>fixture.close());
    const {db}=fixture,key=randomBytes(32),now=syntheticWindow(),payload=ratePayload('example_known'),org=randomUUID(),user=randomUUID();
    await db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${org},${payload.orgCode})`);
      await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${user},${org},${payload.login},1)`);
      await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${user},'OWNER')`);
    });
    await setFixturePassword(db,CONFIRM,org,user,payload.password);
    const real=db.loginRateTransaction.bind(db);let injected=0;
    // Fixture-only fault injection AFTER the real reservation and valid credential read, BEFORE commit.
    // A genuine database constraint failure, not a simulated HTTP response.
    db.loginRateTransaction=work=>real(async tx=>{
      const snapshot=await work(tx);assert(snapshot);injected++;
      await tx.execute(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported) VALUES('GLOBAL',${rateHash(key,'GLOBAL','failure')},${BigInt(now)},0,0)`);
      return snapshot;
    });
    const service=AuthSessions.fixture(db,CONFIRM,key,()=>now);
    const endpoint=await rateHttpApp(service);st.after(()=>endpoint.app.close());
    await assert.rejects(service.login('MINI',payload,requestContext()));
    const failed=await rateHttpLogin(endpoint,payload,'MINI');assert.equal(failed.status,500);assert.equal(injected,2);
    assert.equal((await db.read(sql`SELECT kind FROM login_rate_bucket`)).length,0);
    assert.equal((await auditRows(db)).length,0);assert.equal(await countSessions(db),0n);
    // The same genuine valid login can succeed after rollback, without stale quota or lock.
    db.loginRateTransaction=real;
    assert.equal((await service.login('MINI',payload,requestContext())).kind,'ok');
    assert.equal(await countSessions(db),1n);
    await assertBucket(db,key,'GLOBAL','all',now,1);assert.equal((await auditRows(db)).length,1);
  });
  await t.test('[示例] dedicated transaction leaves normal isolation unchanged and rolls back its lock/reservation',async st=>{
    const fixture=await createFixture();st.after(()=>fixture.close());
    const {db}=fixture,key=randomBytes(32),now=syntheticWindow();
    if(db.dialect==='postgres') {
      assert.equal((await db.transaction(tx=>tx.query(sql`SHOW transaction_isolation`)))[0].transaction_isolation,'serializable');
      assert.equal((await db.loginRateTransaction(tx=>tx.query(sql`SHOW transaction_isolation`)))[0].transaction_isolation,'read committed');
      assert.equal((await db.transaction(tx=>tx.query(sql`SHOW transaction_isolation`)))[0].transaction_isolation,'serializable');
    }
    const rollback=new Error('isolated rollback marker');
    await assert.rejects(db.loginRateTransaction(async tx=>{
      await tx.execute(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported) VALUES('GLOBAL',${rateHash(key,'GLOBAL','all')},${BigInt(now)},1,0)`);
      throw rollback;
    }),error=>error===rollback);
    assert.equal(await bucketState(db,key,'GLOBAL','all'),null);
    const service=AuthSessions.fixture(fixture.fork(),CONFIRM,key,()=>now);
    assert.equal((await service.login('MINI',ratePayload(),requestContext())).kind,'invalid');
    await assertBucket(db,key,'GLOBAL','all',now,1);
    assert.equal(await countSessions(db),0n);
    if(db.dialect==='postgres') {
      // Prove the real lock wait is bounded, is acquired before observing time, and rolls back on failure.
      let release,entered,clockReads=0,current=now;
      const gate=new Promise(resolve=>{release=resolve;});
      const acquired=new Promise(resolve=>{entered=resolve;});
      const holder=db.loginRateTransaction(async()=>{entered();await gate;});
      await acquired;
      const waitingService=AuthSessions.fixture(fixture.fork(),CONFIRM,key,()=>{clockReads++;return current;});
      try {
        await assert.rejects(waitingService.login('MINI',ratePayload('example_wait'),requestContext()),e=>e?.code==='55P03');
        assert.equal(clockReads,0);assert.equal(await countSessions(db),0n);
        await assertBucket(db,key,'GLOBAL','all',now,1);
      } finally {release();await holder;}
      current+=Number(RATE_WINDOW);
      assert.equal((await waitingService.login('MINI',ratePayload('example_wait'),requestContext())).kind,'invalid');
      await assertBucket(db,key,'GLOBAL','all',current,1);
      assert(clockReads>=1);
    }
  });
}
