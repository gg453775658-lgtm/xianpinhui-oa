import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {request as rawRequest} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
import {readFile,writeFile,chmod,unlink,symlink,link,readdir,lstat,rm} from 'node:fs/promises';
import {renameSync,readdirSync,readlinkSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {URL} from 'node:url';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ROLE_CODES,ACTION_CODES,definition,sql,fieldBigInt,loadEnabledSubject,recordFoundationPosting,executeMasterCommand,executeSkuCommand,executePartyCommand,executeWarehouseCommand,buildEvidenceManifest,reconcileEvidenceFixture,restoreEvidenceFixture,EVIDENCE_LIMIT} from '../../packages/db/dist/index.js';
import {setFixturePassword} from '../../packages/db/dist/fixture.js';
import {EvidenceFixtureStore,bindEvidenceFixture,isBoundEvidenceFixture} from '../../packages/db/dist/core/evidence-storage.js';
import {Database,sameLiveFixtureDatabase} from '../../packages/db/dist/connection.js';
const CONFIRM='ISOLATED_TEST_ONLY';
const root=p=>'/api/v1/core/projects/'+p+'/evidence-attachments';
const digest=b=>createHash('sha256').update(b).digest('hex');
const uid=()=>randomUUID();
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNUcGhgYGBgYmBgYGBgAAAKSgDkQ0bIaAAAAABJRU5ErkJggg==','base64');
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDz2iiivoTzD//Z','base64');
// A real tiny blank synthetic PDF with object offsets and xref; no actual document or PII.
function pdf(padding=0){
  const parts=['%PDF-1.4\n% EXAMPLE ONLY\n'+' '.repeat(padding)+'\n'],offsets=[0];
  for(const [i,value] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>'].entries()){
    offsets.push(Buffer.byteLength(parts.join('')));parts.push((i+1)+' 0 obj\n'+value+'\nendobj\n');
  }
  const at=Buffer.byteLength(parts.join(''));parts.push('xref\n0 4\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');
  return Buffer.from(parts.join(''));
}
const tiny=pdf();
function exactPdf(){
  let pad=EVIDENCE_LIMIT-tiny.length,bytes=pdf(pad);
  for(let i=0;i<5&&bytes.length!==EVIDENCE_LIMIT;i++){pad+=EVIDENCE_LIMIT-bytes.length;bytes=pdf(pad);}
  assert.equal(bytes.length,EVIDENCE_LIMIT);return {pad,bytes};
}
const active={status:'ACTIVE',validFrom:'2000-01-01',validUntilExclusive:null};
const fixedRoles=[...ROLE_CODES,'OTHER_BUYER','OTHER_PROJECT','MIXED','FOREIGN','NO_ROLE'];
function seedPlan(extra=true){
  return {
    org:uid(),foreign:uid(),
    projects:Object.fromEntries(['p1','p2','pool','overhead','unknown','future','past','foreign'].map(k=>[k,uid()])),
    users:Object.fromEntries((extra?fixedRoles:[...ROLE_CODES,'MIXED','NO_ROLE']).map(k=>[k,uid()])),
    passwords:Object.fromEntries((extra?fixedRoles:[...ROLE_CODES,'MIXED','NO_ROLE']).map(k=>[k,randomBytes(24).toString('base64url')]))
  };
}
const company=(p,r)=>r==='FOREIGN'?p.foreign:p.org;
const orgCode=r=>r==='FOREIGN'?'EX_EVIDENCE_FOREIGN':'EX_EVIDENCE';
const loginName=r=>'example_evidence_'+r.toLowerCase();
async function seed(db,p){
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${p.org},'EX_EVIDENCE'),(${p.foreign},'EX_EVIDENCE_FOREIGN')`);
    for(const [k,project] of Object.entries(p.projects)){
      const o=k==='foreign'?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${project},${o},${'EX_'+k.toUpperCase()})`);
      if(k!=='unknown')await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES(${o},${project},${'[示例] '+k},${k==='overhead'?'OVERHEAD':k==='pool'?'COMMON_POOL':'BUSINESS'},'ACTIVE',${k==='future'?'9999-01-01':'2000-01-01'},${k==='past'?'2001-01-01':null},1)`);
    }
    for(const [r,user] of Object.entries(p.users)){
      const o=company(p,r);
      await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${user},${o},${loginName(r)},1)`);
      const roles=r==='FOREIGN'?['OWNER']:r==='MIXED'?['ADMIN','PURCHASER']:r==='OTHER_BUYER'||r==='OTHER_PROJECT'?['PURCHASER']:r==='NO_ROLE'?[]:[r];
      for(const role of roles){
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${user},${role})`);
        if(role==='OWNER')continue;
        const projects=r==='OTHER_PROJECT'||r==='MIXED'&&role==='PURCHASER'?[p.projects.p2]:[p.projects.p1,p.projects.pool,p.projects.overhead,p.projects.unknown,p.projects.future,p.projects.past];
        for(const project of projects)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${user},${role},${project})`);
      }
    }
  });
}
async function passwords(db,p){for(const r of Object.keys(p.users))await setFixturePassword(db,CONFIRM,company(p,r),p.users[r],p.passwords[r]);}
async function server(service,store){
  const temp=createServer();await new Promise((resolve,reject)=>{temp.once('error',reject);temp.listen(0,'127.0.0.1',resolve);});
  const port=temp.address().port;await new Promise((resolve,reject)=>temp.close(e=>e?reject(e):resolve()));
  const origin='http://127.0.0.1:'+port,app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin},...(store?{fixtureEvidence:store}:{})});
  try{await app.listen({host:'127.0.0.1',port});}catch(e){await app.close();throw e;}return {origin,app};
}
function cookie(response){
  const all=response.headers.getSetCookie(),session=all.find(x=>x.startsWith('__Host-xph_session=')),csrf=all.find(x=>x.startsWith('__Host-xph_csrf='));
  assert(session&&csrf&&session.includes('HttpOnly')&&session.includes('Secure')&&session.includes('SameSite=Strict'));
  return {cookie:session.split(';')[0]+'; '+csrf.split(';')[0],csrf:csrf.split(';')[0].slice('__Host-xph_csrf='.length)};
}
async function http(ep,method,path,headers={},body){
  const init={method,headers:{...headers}};
  if(body!==undefined){
    if(Buffer.isBuffer(body))init.body=body;
    else{init.headers['content-type']??='application/json';init.body=JSON.stringify(body);}
  }
  const res=await fetch(ep.origin+path,init);
  const data=res.headers.get('content-type')?.startsWith('application/json')?await res.json():Buffer.from(await res.arrayBuffer());
  assert.equal(res.headers.get('cache-control'),'no-store');
  if(!Buffer.isBuffer(data))assert.equal(res.headers.get('x-request-id'),data.requestId);
  return {status:res.status,data,res};
}
const ok=r=>{assert.equal(r.status,200,Buffer.isBuffer(r.data)?'Unexpected response status':JSON.stringify(r.data));return r.data;};
async function expect(p,status){const r=await p;assert.equal(r.status,status,Buffer.isBuffer(r.data)?'Unexpected binary response':JSON.stringify(r.data));return r;}
async function count(db,q){return fieldBigInt((await db.read(q))[0].n);}
async function counts(db){return Promise.all([sql`SELECT COUNT(*) AS n FROM attachment`,sql`SELECT COUNT(*) AS n FROM attachment_audit_event`,sql`SELECT COUNT(*) AS n FROM attachment_command`].map(q=>count(db,q)));}
async function auditFailure(db,enable){
  await db.transaction(async tx=>{
    if(db.dialect==='sqlite'){
      if(enable)await tx.execute(sql`CREATE TRIGGER example_attachment_audit_failure BEFORE INSERT ON attachment_audit_event BEGIN SELECT RAISE(ABORT,'example audit write blocked'); END`);
      else await tx.execute(sql`DROP TRIGGER example_attachment_audit_failure`);
    }else{
      if(enable){await tx.execute(sql`CREATE FUNCTION example_attachment_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example audit write blocked'; END; $$`);await tx.execute(sql`CREATE TRIGGER example_attachment_audit_failure BEFORE INSERT ON attachment_audit_event FOR EACH ROW EXECUTE FUNCTION example_attachment_audit_failure()`);}
      else{await tx.execute(sql`DROP TRIGGER example_attachment_audit_failure ON attachment_audit_event`);await tx.execute(sql`DROP FUNCTION example_attachment_audit_failure()`);}
    }
  });
}
async function downloadCheck(r,bytes,id){
  assert.equal(r.status,200);assert(Buffer.isBuffer(r.data));assert.deepEqual(r.data,bytes);assert.equal(r.res.headers.get('content-type'),'application/octet-stream');
  assert.equal(r.res.headers.get('content-disposition'),'attachment; filename="evidence-'+id+'.bin"');assert.equal(r.res.headers.get('x-content-type-options'),'nosniff');
}
function raw(ep,path,headers,chunks,{hold=false}={}){
  return new Promise((resolve,reject)=>{
    const req=rawRequest(ep.origin+path,{method:'POST',headers},res=>{
      const bufs=[];res.on('data',b=>bufs.push(b));res.on('end',()=>{resolve({status:res.statusCode,body:Buffer.concat(bufs)});if(hold)req.destroy();});
    });
    req.on('error',reject);req.setTimeout(15000,()=>req.destroy(new Error('fixture raw timeout')));
    for(const chunk of chunks)req.write(chunk);
    if(!hold)req.end();
  });
}
function pauseAfter(store,method,count=1){
  const proto=Object.getPrototypeOf(store),original=proto[method];let entered,release,arrived=0;
  const seen=Promise.race([new Promise(r=>{entered=r;}),wait(20000,undefined,{ref:false}).then(()=>{throw new Error('Expected real I/O checkpoint was not reached');})]),gate=new Promise(r=>{release=r;});
  proto[method]=async function(...args){const result=await original.apply(this,args);if(this===store){if(++arrived===count)entered();await gate;}return result;};
  return {seen,release,restore(){proto[method]=original;release();}};
}
// Only synthetic fixture roots that this test itself owns are moved. No real paths.
function swapFixtureRoots(first,second){
  const parked=first+'-parked-'+uid();
  renameSync(first,parked);
  try{renameSync(second,first);}catch(error){renameSync(parked,first);throw error;}
  return {parked,restore(){renameSync(first,second);renameSync(parked,first);}};
}
function heldDirectoryCount(root){
  let count=0;
  for(const entry of readdirSync('/proc/self/fd')){
    try{if(readlinkSync('/proc/self/fd/'+entry)===root)count++;}
    catch(error){if(error.code!=='ENOENT')throw error;}
  }
  return count;
}
export async function runEvidenceSuite(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=seedPlan(),r=p.projects,rate=randomBytes(32),web={},mini={};let one,two,target;
  const paths=[],originals=new Map(),rootDir=store.fixtureRootForTests();
  const auth=(role,ch='WEB',ep=one,write=false)=>ch==='WEB'?{cookie:web[role].cookie,...(write?{origin:ep.origin,'x-csrf-token':web[role].csrf}:{})}:{authorization:'Bearer '+mini[role]};
  async function login(role,ch){
    const out=await http(one,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:one.origin}:{},{orgCode:orgCode(role),login:loginName(role),password:p.passwords[role]});
    const data=ok(out);if(ch==='WEB')web[role]=cookie(out.res);else mini[role]=data.accessToken;
    assert.equal(ok(await http(one,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',auth(role,ch))).userId,p.users[role]);
  }
  const headers=(role,ch,mime,key,ep=one)=>({...auth(role,ch,ep,true),'content-type':mime,'idempotency-key':key});
  const upload=(role,project,bytes=tiny,mime='application/pdf',key=uid(),ch='WEB',ep=one,extra={})=>http(ep,'POST',root(project),{...headers(role,ch,mime,key,ep),...extra},bytes);
  const get=(role,project,id,ch='WEB',ep=one,suffix='')=>http(ep,'GET',root(project)+'/'+id+suffix,auth(role,ch,ep));
  const downloads=(role,project,id,ch='WEB',ep=one)=>get(role,project,id,ch,ep,'/download');
  const stored=async id=>(await db.read(sql`SELECT * FROM attachment WHERE id=${id}`))[0];
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();if(target)await target.close();}finally{await fixture.close();}});
  await t.test('[示例] fresh 00800 exact action and binding, health-only defaults, six real roles + scoped buyers in both channels',async()=>{
    const history=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);assert.equal(history.length,29);assert.equal(history[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(history[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(history[26].migration_name,'20261230002700_core_inventory_count');assert.equal(history[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(history[24].migration_name,'20261230002500_smart_text_intake');assert.equal(history[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(history[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(history[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(history[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(history[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(history[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(history[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(history[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(history[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(history[14].migration_name,'20261230001500_core_customer_grade');assert.equal(history[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(history[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(history[11].migration_name,'20261230001200_core_receipt_arrival');assert.equal(history[10].migration_name,'20261230001100_core_feature_configuration');assert.equal(history[7].migration_name,'20261230000800_core_evidence_attachment');assert.equal(history[8].migration_name,'20261230000900_core_evidence_register_review');assert.equal(history[9].migration_name,'20261230001000_core_purchase_order');
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(x=>x.code),[...ACTION_CODES].sort());
    const relations=(await db.read(sql`SELECT role_code,permission_code FROM role_permission`)).map(x=>x.role_code+':'+x.permission_code).sort();
    assert.deepEqual(relations,ACTION_CODES.flatMap(a=>definition(a).roles.map(role=>role+':'+a)).sort());assert.deepEqual(relations.filter(x=>x.endsWith(':evidence.attachment.read')),['OWNER:evidence.attachment.read','PURCHASER:evidence.attachment.read']);
    assert.deepEqual(await counts(db),[0n,0n,0n]);assert.equal((await lstat(rootDir)).mode&0o777,0o700);assert.deepEqual(await readdir(rootDir),[]);
    await seed(db,p);await passwords(db,p);
    const service=AuthSessions.fixture(db,CONFIRM,rate),fork=AuthSessions.fixture(fixture.fork(),CONFIRM,rate);
    const plain=buildApp();try{assert.equal((await plain.inject({method:'POST',url:root(r.p1),payload:tiny,headers:{'content-type':'application/pdf'}})).statusCode,404);}finally{await plain.close();}
    const noFiles=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:'http://127.0.0.1:19600'}});try{assert.equal((await noFiles.inject({method:'GET',url:root(r.p1)+'/'+uid()})).statusCode,404);}finally{await noFiles.close();}
    assert.throws(()=>buildApp({fixtureEvidence:store}));assert.throws(()=>buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:'http://127.0.0.1:19600'},fixtureEvidence:{}}));
    target=await createFixture();assert.notEqual(target.evidenceStore.fixtureRootForTests(),rootDir);
    assert.throws(()=>buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:'http://127.0.0.1:19600'},fixtureEvidence:target.evidenceStore}));
    // Genuine but previously unbound handles from two actual primary DBs.
    // Direct second-primary attempts use only the actual disposable fixture datasource, never logged.
    if(db.dialect==='sqlite'){
      const main=(await db.read(sql`PRAGMA database_list`)).find(x=>x.name==='main');assert(main&&typeof main.file==='string');
      assert.throws(()=>Database.sqliteFixture(main.file),/already registered/);
    }else{
      const actual=(await db.read(sql`SELECT current_database() AS name`))[0],url=new URL(process.env.XPH_PG_FIXTURE_URL);
      assert(actual&&typeof actual.name==='string');url.pathname='/'+actual.name;
      assert.throws(()=>Database.postgresFixture(url.href),/already registered/);
    }
    const a=db.forkFixture(),b=target.db.forkFixture();
    assert(sameLiveFixtureDatabase(db,a));assert(sameLiveFixtureDatabase(target.db,b));assert(!sameLiveFixtureDatabase(db,b));
    assert(!isBoundEvidenceFixture(a,store));assert(!isBoundEvidenceFixture(b,store));
    assert.throws(()=>bindEvidenceFixture(b,store));assert.throws(()=>bindEvidenceFixture(a,target.evidenceStore));
    assert.throws(()=>EvidenceFixtureStore.isolated(db));assert.throws(()=>EvidenceFixtureStore.isolated(a));assert.throws(()=>EvidenceFixtureStore.isolated({}));
    assert.throws(()=>bindEvidenceFixture({},store));assert.throws(()=>bindEvidenceFixture(a,{}));
    bindEvidenceFixture(a,store);bindEvidenceFixture(b,target.evidenceStore);
    assert(isBoundEvidenceFixture(a,store));assert(isBoundEvidenceFixture(b,target.evidenceStore));assert(!isBoundEvidenceFixture(b,store));assert.throws(()=>bindEvidenceFixture(a,store));assert.throws(()=>bindEvidenceFixture(b,target.evidenceStore));
    assert(AuthSessions.fixture(a,CONFIRM,rate).matchesEvidenceFixture(store));assert(!AuthSessions.fixture(b,CONFIRM,rate).matchesEvidenceFixture(store));
    assert.equal(heldDirectoryCount(rootDir),1);
    const release=store.beginUploadRequest();
    try{await assert.rejects(fixture.close(),e=>e.statusCode===409);assert.equal(heldDirectoryCount(rootDir),1);assert(isBoundEvidenceFixture(db,store));assert.deepEqual(await counts(db),[0n,0n,0n]);}finally{release();}
    one=await server(service,store);two=await server(fork,store);
    for(const role of Object.keys(p.users))for(const ch of ['WEB','MINI'])await login(role,ch);
  });
  let pdfId,pdfKey;
  await t.test('[示例] literal synthetic PDF PNG JPEG originals hash/bytes, own purchase and same-company owner, no inline/raw path/other roles or projects',async()=>{
    for(const [bytes,mime,ch] of [[tiny,'application/pdf','WEB'],[png,'image/png','MINI'],[jpeg,'image/jpeg','WEB']]){
      const key=uid(),a=ok(await upload('PURCHASER',r.p1,bytes,mime,key,ch,two));paths.push(a.id);originals.set(a.id,bytes);
      assert.equal(a.sha256,digest(bytes));assert.equal(a.byteLength,String(bytes.length));assert.equal(a.status,'UNVERIFIED');assert.equal(a.replayed,false);
      assert.deepEqual(Object.keys(a).sort(),['id','projectId','byteLength','mime','sha256','storedAt','status','replayed','requestId'].sort());
      const row=await stored(a.id);assert.equal(row.uploader_id,p.users.PURCHASER);assert.equal((await lstat(join(rootDir,row.object_key))).mode&0o777,0o600);assert.deepEqual(await readFile(join(rootDir,row.object_key)),bytes);
      const before=await counts(db);
      for(const role of ['PURCHASER','OWNER'])for(const channel of ['WEB','MINI']){
        const m=ok(await get(role,r.p1,a.id,channel,two));assert.deepEqual(Object.keys(m).sort(),['id','projectId','mime','byteLength','sha256','storedAt','status','requestId'].sort());assert.equal(m.sha256,a.sha256);assert.equal(m.status,'UNVERIFIED');
      }
      assert.deepEqual(await counts(db),before);
      for(const role of ['PURCHASER','OWNER'])for(const channel of ['WEB','MINI'])await downloadCheck(await downloads(role,r.p1,a.id,channel,two),bytes,a.id);
      assert.equal((await counts(db))[1]-before[1],4n);
      for(const role of ['ADMIN','FINANCE','WAREHOUSE','SALESPERSON','OTHER_BUYER','OTHER_PROJECT','MIXED','FOREIGN','NO_ROLE'])for(const channel of ['WEB','MINI']){
        await expect(get(role,r.p1,a.id,channel),404);await expect(downloads(role,r.p1,a.id,channel),404);
      }
      await expect(get('OWNER',r.p2,a.id),404);await expect(get('OWNER',r.foreign,a.id),404);
      await expect(get('OWNER',r.p1,a.id,'WEB',one,'?objectKey='+row.object_key),400);
      const head=await fetch(one.origin+root(r.p1)+'/'+a.id+'/download',{method:'HEAD',headers:auth('OWNER')});assert.equal(head.status,404);
      if(mime==='application/pdf'){pdfId=a.id;pdfKey=key;}
    }
    const pooled=ok(await upload('PURCHASER',r.pool,png,'image/png'));originals.set(pooled.id,png);paths.push(pooled.id);await downloadCheck(await downloads('OWNER',r.pool,pooled.id),png,pooled.id);
    const other=ok(await upload('OTHER_BUYER',r.p1,tiny,'application/pdf'));paths.push(other.id);originals.set(other.id,tiny);assert.notEqual(other.id,pdfId);assert.notEqual((await stored(other.id)).object_key,(await stored(pdfId)).object_key);
    await expect(downloads('PURCHASER',r.p1,other.id),404);
    const pre=await counts(db),files=await readdir(rootDir);
    for(const role of ROLE_CODES.filter(x=>x!=='PURCHASER'))for(const ch of ['WEB','MINI'])await expect(upload(role,r.p1,tiny,'application/pdf',uid(),ch),404);
    for(const project of [r.p2,r.overhead,r.unknown,r.future,r.past,r.foreign,uid()])await expect(upload('PURCHASER',project),404);
    await expect(upload('MIXED',r.p1),404);
    await expect(http(one,'POST',root(r.p1),{'content-type':'application/pdf','idempotency-key':uid()},tiny),401);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'WEB',one,{origin:'https://example.invalid'}),403);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'WEB',one,{'x-csrf-token':randomBytes(32).toString('base64url')}),403);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'MINI',one,{cookie:web.PURCHASER.cookie}),401);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'MINI',one,{'x-csrf-token':web.PURCHASER.csrf}),403);
    assert.deepEqual(await counts(db),pre);assert.deepEqual((await readdir(rootDir)).sort(),files.sort());
  });
  await t.test('[示例] strict media/framing, non-binary / client URL and names rejected, early authorization and streaming length limit',async()=>{
    const pre=await counts(db),files=await readdir(rootDir);
    for(const [bytes,mime] of [[tiny,'image/png'],[png,'image/jpeg'],[jpeg,'application/pdf'],[png.subarray(0,-1),'image/png'],[jpeg.subarray(0,-2),'image/jpeg'],[tiny.subarray(0,-6),'application/pdf'],[Buffer.from('<svg/>'),'image/svg+xml'],[Buffer.from('https://example.invalid/file'),'text/plain'],[Buffer.from('#!/bin/sh'),'application/octet-stream'],[Buffer.from('PK\u0003\u0004'),'application/zip'],[tiny,'application/pdf; charset=utf-8']])await expect(upload('PURCHASER',r.p1,bytes,mime),415);
    const noCrc=Buffer.from(png);noCrc[25]^=1;await expect(upload('PURCHASER',r.p1,noCrc,'image/png'),415);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf','invalid key'),400);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'WEB',one,{'content-disposition':'attachment; filename="../another.pdf"'}),415);
    await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'WEB',one,{'content-encoding':'gzip'}),415);
    await expect(http(one,'POST',root(r.p1)+'?objectKey='+uid(),headers('PURCHASER','WEB','application/pdf',uid()),tiny),400);
    await expect(http(one,'POST',root(r.p1),{...auth('PURCHASER','WEB',one,true),'idempotency-key':uid()},{url:'https://example.invalid/file'}),415);
    // Real socket sends only first byte of claimed body and gets denial before the rest is sent.
    const early=await raw(one,root(r.p1),{...headers('FINANCE','WEB','application/pdf',uid()),'content-length':'1024'},[Buffer.from('x')],{hold:true});assert.equal(early.status,404);
    const tooLong=await raw(one,root(r.p1),{...headers('PURCHASER','MINI','application/pdf',uid()),'content-length':String(EVIDENCE_LIMIT+1)},[Buffer.from('x')],{hold:true});assert.equal(tooLong.status,413);
    const large=Buffer.alloc(EVIDENCE_LIMIT+1,32);
    const streamed=await raw(two,root(r.p1),{...headers('PURCHASER','MINI','application/pdf',uid(),two),'transfer-encoding':'chunked'},[large.subarray(0,EVIDENCE_LIMIT),large.subarray(EVIDENCE_LIMIT)]);assert.equal(streamed.status,413);
    assert.deepEqual(await counts(db),pre);assert.deepEqual((await readdir(rootDir)).sort(),files.sort());
    const {bytes:boundary}=exactPdf(),receipt=ok(await upload('PURCHASER',r.p1,boundary,'application/pdf',uid(),'MINI',two));
    assert.equal(receipt.byteLength,String(EVIDENCE_LIMIT));paths.push(receipt.id);originals.set(receipt.id,boundary);
    await downloadCheck(await downloads('OWNER',r.p1,receipt.id,'WEB',one),boundary,receipt.id);
  });
  await t.test('[示例] idempotency lost response and across-handle one committed upload; distinct contents/key conflict',async()=>{
    const pre=await counts(db);
    const replay=ok(await upload('PURCHASER',r.p1,tiny,'application/pdf',pdfKey,'MINI',two));assert.equal(replay.id,pdfId);assert.equal(replay.replayed,true);assert.deepEqual(await counts(db),pre);
    await expect(upload('PURCHASER',r.p1,png,'image/png',pdfKey),409);await expect(upload('PURCHASER',r.pool,tiny,'application/pdf',pdfKey),409);
    const key=uid(),gate=pauseAfter(store,'writeOriginal',2);
    const pair=Promise.all([upload('PURCHASER',r.p1,jpeg,'image/jpeg',key,'WEB',one),upload('PURCHASER',r.p1,jpeg,'image/jpeg',key,'MINI',two)]);
    let a;
    try{await gate.seen;await expect(upload('PURCHASER',r.p1,png,'image/png',uid(),'MINI',one),429);gate.release();a=(await pair).map(ok);}finally{gate.restore();}
    assert.equal(a[0].id,a[1].id);assert.deepEqual(a.map(x=>x.replayed).sort(),[false,true]);assert.deepEqual((await counts(db)).map((v,i)=>v-pre[i]),[1n,1n,1n]);paths.push(a[0].id);originals.set(a[0].id,jpeg);
    const row=await stored(a[0].id);assert.deepEqual(await readFile(join(rootDir,row.object_key)),jpeg);
  });
  await t.test('[示例] real post-write / post-read scope revocation before DB commit; no bytes or references; stopped project fails closed',async()=>{
    let pre=await counts(db),gate=pauseAfter(store,'writeOriginal'),inflight=upload('PURCHASER',r.p1,png,'image/png',uid(),'MINI',one);
    try{await gate.seen;await db.transaction(tx=>tx.execute(sql`DELETE FROM project_member WHERE org_id=${p.org} AND user_id=${p.users.PURCHASER} AND role_code='PURCHASER' AND project_id=${r.p1}`));gate.release();await expect(inflight,401);}finally{gate.restore();}
    assert.deepEqual(await counts(db),pre);
    await login('PURCHASER','MINI');await expect(downloads('PURCHASER',r.p1,pdfId,'MINI'),404);
    await db.transaction(tx=>tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.users.PURCHASER},'PURCHASER',${r.p1})`));
    await login('PURCHASER','MINI');await login('PURCHASER','WEB');
    pre=await counts(db);gate=pauseAfter(store,'readVerified');inflight=downloads('PURCHASER',r.p1,pdfId,'MINI',two);
    try{await gate.seen;await db.transaction(tx=>tx.execute(sql`UPDATE project_profile SET status='INACTIVE',version=version+1 WHERE org_id=${p.org} AND project_id=${r.p1}`));gate.release();const result=await expect(inflight,404);assert(!Buffer.isBuffer(result.data));}finally{gate.restore();}
    await expect(get('OWNER',r.p1,pdfId),404);await expect(upload('PURCHASER',r.p1),404);assert.deepEqual(await counts(db),pre);
    await db.transaction(tx=>tx.execute(sql`UPDATE project_profile SET status='ACTIVE',version=version+1 WHERE org_id=${p.org} AND project_id=${r.p1}`));
    await expect(downloads('PURCHASER',r.p1,pdfId,'MINI'),200);
    const prior=await counts(db);gate=pauseAfter(store,'readVerified');inflight=downloads('OWNER',r.p1,pdfId,'MINI',two);
    try{await gate.seen;await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${p.org} AND user_id=${p.users.OWNER} AND role_code='OWNER'`));gate.release();const denied=await expect(inflight,401);assert(!Buffer.isBuffer(denied.data));}finally{gate.restore();}
    assert.deepEqual(await counts(db),prior);
    await db.transaction(tx=>tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.users.OWNER},'OWNER')`));await login('OWNER','MINI');await login('OWNER','WEB');
  });
  await t.test('[示例] actual audit rollback, missing, corrupted, symlink/hardlink and insecure root fail closed; replay also verifies original',async()=>{
    const row=await stored(pdfId),path=join(rootDir,row.object_key),original=await readFile(path),pre=await counts(db);
    await auditFailure(db,true);
    try{await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',uid(),'MINI'),500);const failure=await expect(downloads('OWNER',r.p1,pdfId),500);assert(!Buffer.isBuffer(failure.data));}finally{await auditFailure(db,false);}
    assert.deepEqual(await counts(db),pre);
    await unlink(path);
    try{
      await expect(downloads('OWNER',r.p1,pdfId),503);await expect(upload('PURCHASER',r.p1,tiny,'application/pdf',pdfKey),503);
      assert((await reconcileEvidenceFixture(db,store,CONFIRM)).missingIds.includes(pdfId));await assert.rejects(buildEvidenceManifest(db,store,CONFIRM));
      const corrupt=Buffer.from(original);corrupt[10]^=1;await writeFile(path,corrupt,{flag:'wx',mode:0o600});
      await expect(downloads('OWNER',r.p1,pdfId),503);assert((await reconcileEvidenceFixture(db,store,CONFIRM)).corruptIds.includes(pdfId));await unlink(path);
      const outside=await target.evidenceStore.writeOriginal(original,'application/pdf'),foreignPath=join(target.evidenceStore.fixtureRootForTests(),outside.objectKey);
      await symlink(foreignPath,path);await expect(downloads('OWNER',r.p1,pdfId),503);assert((await reconcileEvidenceFixture(db,store,CONFIRM)).corruptIds.includes(pdfId));await unlink(path);
      await link(foreignPath,path);await expect(downloads('OWNER',r.p1,pdfId),503);await unlink(path);
      assert.deepEqual(await readFile(foreignPath),original);await unlink(foreignPath);
    }finally{await rm(path,{force:true});await writeFile(path,original,{flag:'wx',mode:0o600});}
    await chmod(rootDir,0o755);
    try{await expect(upload('PURCHASER',r.p1,png,'image/png'),503);await expect(downloads('OWNER',r.p1,pdfId),503);}finally{await chmod(rootDir,0o700);}
    assert.deepEqual(await counts(db),pre);
    const auditRows=await db.read(sql`SELECT * FROM attachment_audit_event`);
    assert(auditRows.every(a=>['UPLOAD','DOWNLOAD'].includes(a.operation)&&a.mime&&a.request_id&&a.byte_length>0));
    assert(auditRows.every(a=>!('object_key'in a)&&!('sha256'in a)&&!('name'in a)&&!('token'in a)));
  });
  await t.test('[示例] pinned directory FD: actual two-root replacement in write/read I/O window has no foreign file side effect or successful audit/reference',async()=>{
    const foreign=target.evidenceStore,foreignPath=foreign.fixtureRootForTests(),sentinel=await foreign.writeOriginal(tiny,'application/pdf');
    const foreignFiles=(await readdir(foreignPath)).sort(),before=await counts(db),sourceFiles=(await readdir(rootDir)).sort();
    async function race(method,operation){
      const proto=Object.getPrototypeOf(store),original=proto[method];let swap;
      proto[method]=function(...args){
        const pending=original.apply(this,args);
        // The real async open has been dispatched; the controlled test immediately moves only
        // its two own roots before the awaited open/stat callback resumes.
        if(this===store&&!swap)swap=swapFixtureRoots(rootDir,foreignPath);
        return pending;
      };
      try{
        const result=await expect(operation(),503);assert(!Buffer.isBuffer(result.data));assert(swap);
        assert.deepEqual((await readdir(rootDir)).sort(),foreignFiles);
        assert.deepEqual(await readFile(join(rootDir,sentinel.objectKey)),tiny);
        const parkedFiles=await readdir(swap.parked);
        for(const key of parkedFiles.filter(k=>!sourceFiles.includes(k)))assert.equal((await lstat(join(swap.parked,key))).size,0);
        assert.deepEqual(await counts(db),before);
      }finally{proto[method]=original;if(swap)swap.restore();}
      assert.equal(heldDirectoryCount(rootDir),1);assert.equal(heldDirectoryCount(foreignPath),1);
      assert.deepEqual(await foreign.readVerified(sentinel),tiny);
    }
    try{
      await race('writeOriginal',()=>upload('PURCHASER',r.p1,png,'image/png',uid(),'MINI',one));
      await race('readVerified',()=>downloads('OWNER',r.p1,pdfId,'MINI',two));
      const created=ok(await upload('PURCHASER',r.p1,png,'image/png',uid(),'MINI',two));paths.push(created.id);originals.set(created.id,png);
      await downloadCheck(await downloads('OWNER',r.p1,created.id),png,created.id);
    }finally{await unlink(join(foreignPath,sentinel.objectKey));}
  });
  await t.test('[示例] immutable metadata / audit / command, direct DB same-org and format constraints with original rows retained',async()=>{
    const a=await stored(pdfId),pre=await counts(db);
    for(const q of [
      sql`UPDATE attachment SET status='STORED' WHERE id=${a.id}`,
      sql`UPDATE attachment SET sha256=${'0'.repeat(64)} WHERE id=${a.id}`,
      sql`DELETE FROM attachment WHERE id=${a.id}`,
      sql`UPDATE attachment_audit_event SET result='STORED' WHERE attachment_id=${a.id}`,
      sql`DELETE FROM attachment_audit_event WHERE attachment_id=${a.id}`,
      sql`UPDATE attachment_command SET request_hash=${'0'.repeat(64)} WHERE idem_key=${pdfKey}`,
      sql`DELETE FROM attachment_command WHERE idem_key=${pdfKey}`,
    ])await assert.rejects(db.transaction(tx=>tx.execute(q)));
    const insert=(id,key,sha,len,mime,project,actor,org=p.org)=>sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${id},${org},${project},${actor},${key},${sha},${len},${mime},${BigInt(Date.now())},'UNVERIFIED')`;
    for(const args of [[uid(),a.object_key,a.sha256,1,'application/pdf',r.p1,p.users.PURCHASER],[uid(),'../abc',a.sha256,1,'application/pdf',r.p1,p.users.PURCHASER],[uid(),digest(randomBytes(8)),'G'.repeat(64),1,'application/pdf',r.p1,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,0,'application/pdf',r.p1,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,EVIDENCE_LIMIT+1,'application/pdf',r.p1,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,1,'text/html',r.p1,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,1,'application/pdf',r.overhead,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,1,'application/pdf',r.unknown,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,1,'application/pdf',r.foreign,p.users.PURCHASER],[uid(),digest(randomBytes(8)),a.sha256,1,'application/pdf',r.p1,p.users.FOREIGN]])await assert.rejects(db.transaction(tx=>tx.execute(insert(...args))));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO attachment_audit_event(id,org_id,project_id,actor_id,attachment_id,operation,result,mime,byte_length,request_id,occurred_ms) VALUES(${uid()},${p.org},${r.p1},${p.users.OTHER_BUYER},${a.id},'UPLOAD','STORED',${a.mime},${fieldBigInt(a.byte_length)},${uid()},${BigInt(Date.now())})`)));
    if(db.dialect==='sqlite'){
      // Even without recursive delete triggers, conflicts are explicitly rejected.
      await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(sql`INSERT OR REPLACE INTO attachment SELECT * FROM attachment WHERE id=${a.id}`);}));
      await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(sql`INSERT OR REPLACE INTO attachment_audit_event SELECT * FROM attachment_audit_event WHERE attachment_id=${a.id} AND operation='UPLOAD'`);}));
      await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(sql`INSERT OR REPLACE INTO attachment_command SELECT * FROM attachment_command WHERE idem_key=${pdfKey}`);}));
    }else{
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO attachment SELECT * FROM attachment WHERE id=${a.id} ON CONFLICT(id) DO UPDATE SET sha256=excluded.sha256`)));
    }
    assert.deepEqual(await stored(pdfId),a);assert.deepEqual(await counts(db),pre);
  });
  await t.test('[示例] stop fixture apps, explicit reference manifest, orphan isolation, independent new target root with verified bytes and bad reference rejection',async()=>{
    await one.app.close();one=null;await two.app.close();two=null;
    const manifest=await buildEvidenceManifest(db,store,CONFIRM),check=await reconcileEvidenceFixture(db,store,CONFIRM);
    assert.equal(manifest.schema.length,29);assert.equal(manifest.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(manifest.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(manifest.schema[26].name,'20261230002700_core_inventory_count');assert.equal(manifest.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(manifest.schema[24].name,'20261230002500_smart_text_intake');assert.equal(manifest.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(manifest.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(manifest.schema[21].name,'20261230002200_core_cash_registration_allocation');assert.equal(manifest.schema[20].name,'20261230002100_core_signed_return_and_red_correction');assert.equal(manifest.schema[19].name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(manifest.schema[18].name,'20261230001900_core_delivery_signature_receivable');assert.equal(manifest.schema[16].name,'20261230001700_core_stock_reservation');assert.equal(manifest.schema[17].name,'20261230001800_core_stock_dispatch_transit');assert.equal(manifest.schema[15].name,'20261230001600_core_manual_sales_order');assert.equal(manifest.format,'XPH_EVIDENCE_V4');assert.deepEqual(manifest.titleProofBindings,[]);assert.equal(manifest.objects.length,paths.length);assert.match(manifest.waterpoint,/^[0-9a-f]{64}$/);assert.deepEqual(check.missingIds,[]);assert.deepEqual(check.corruptIds,[]);assert(check.orphanKeys.length>=2);
    for(const a of manifest.objects){assert.equal(a.sha256,digest(originals.get(a.id)));assert.deepEqual(await readFile(join(rootDir,a.objectKey)),originals.get(a.id));}
    // Simulate an independently restored DB reference set; this is not a full database backup.
    await seed(target.db,p);
    await target.db.transaction(async tx=>{
      for(const a of manifest.objects)await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${a.id},${a.orgId},${a.projectId},${a.uploaderId},${a.objectKey},${a.sha256},${a.byteLength},${a.mime},${BigInt(a.createdMs)},'UNVERIFIED')`);
    });
    const targetDir=target.evidenceStore.fixtureRootForTests(),initial=await readdir(targetDir);
    await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,{...manifest,waterpoint:'0'.repeat(64)},CONFIRM));
    await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,{...manifest,objects:manifest.objects.map((a,i)=>i? a:{...a,objectKey:'0'.repeat(64)})},CONFIRM));
    await assert.rejects(restoreEvidenceFixture(db,store,db,store,manifest,CONFIRM));assert.deepEqual(await readdir(targetDir),initial);
    const restored=await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM);assert.deepEqual(restored,{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest);
    const targetKeys=(await readdir(targetDir)).sort();assert.deepEqual(targetKeys,manifest.objects.map(a=>a.objectKey).sort());
    assert(check.orphanKeys.every(k=>!targetKeys.includes(k)));assert.deepEqual(await reconcileEvidenceFixture(db,store,CONFIRM),check);
    for(const a of manifest.objects){assert.deepEqual(await readFile(join(targetDir,a.objectKey)),originals.get(a.id));assert.equal((await lstat(join(targetDir,a.objectKey))).mode&0o777,0o600);}
    await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM));
    // Real restored root is served only through its own real fixture session, not the source's token.
    for(const role of ['OWNER','OTHER_BUYER'])await setFixturePassword(target.db,CONFIRM,p.org,p.users[role],p.passwords[role]);
    const restoredApp=await server(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);
    try{
      await expect(http(restoredApp,'GET',root(r.p1)+'/'+pdfId+'/download',auth('OWNER','MINI')),401);
      for(const role of ['OWNER','OTHER_BUYER']){
        const login=ok(await http(restoredApp,'POST','/api/v1/auth/mini/login',{},{orgCode:orgCode(role),login:loginName(role),password:p.passwords[role]}));
        const h={authorization:'Bearer '+login.accessToken},result=await http(restoredApp,'GET',root(r.p1)+'/'+pdfId+'/download',h);
        if(role==='OWNER')await downloadCheck(result,tiny,pdfId);else assert.equal(result.status,404);
      }
    }finally{await restoredApp.app.close();}
    const first=manifest.objects[0],dest=join(targetDir,first.objectKey);await unlink(dest);
    assert((await reconcileEvidenceFixture(target.db,target.evidenceStore,CONFIRM)).missingIds.includes(first.id));await assert.rejects(buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM));
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),manifest);
  });
}

// Separate actual fixture roots for byte and count bounds; no artificial lowered limits.
export async function runEvidenceCapacity(t,createFixture){
  const bytesFixture=await createFixture(),countFixture=await createFixture();
  t.after(async()=>{try{await bytesFixture.close();}finally{await countFixture.close();}});
  const store=bytesFixture.evidenceStore,other=countFixture.evidenceStore;
  await t.test('[示例] two in-flight requests/writes per actual root, independent roots, release and no file overwrite',async()=>{
    const release1=store.beginUploadRequest(),release2=store.beginUploadRequest(),independent=other.beginUploadRequest();
    try{assert.throws(()=>store.beginUploadRequest(),e=>e.statusCode===429);}finally{release1();release1();release2();independent();}
    const made=await Promise.allSettled([other.writeOriginal(tiny,'application/pdf'),other.writeOriginal(png,'image/png'),other.writeOriginal(jpeg,'image/jpeg')]);
    assert.equal(made.filter(r=>r.status==='fulfilled').length,2);assert.equal(made.filter(r=>r.status==='rejected'&&r.reason.statusCode===429).length,1);
    const leftovers=(await readdir(other.fixtureRootForTests()));assert.equal(leftovers.length,2);
    for(const result of made)if(result.status==='fulfilled'){assert.equal(digest(await other.readVerified(result.value)),result.value.sha256);}
  });
  await t.test('[示例] real 8MiB item and aggregate 64MiB, all unreferenced originals count; reject item+1 and 64MiB+1',async()=>{
    const {pad,bytes:large}=exactPdf();
    await assert.rejects(store.writeOriginal(pdf(pad+1),'application/pdf'),e=>e.statusCode===413);
    for(let i=0;i<8;i++){const d=await store.writeOriginal(large,'application/pdf');assert.equal(d.byteLength,EVIDENCE_LIMIT);}
    const dir=store.fixtureRootForTests(),keys=await readdir(dir);assert.equal(keys.length,8);
    const stats=await Promise.all(keys.map(k=>lstat(join(dir,k))));assert.equal(stats.reduce((sum,st)=>sum+st.size,0),64*1024*1024);
    await assert.rejects(store.writeOriginal(tiny,'application/pdf'),e=>e.statusCode===413);assert.equal((await readdir(dir)).length,8);assert.deepEqual(await counts(bytesFixture.db),[0n,0n,0n]);
  });
  await t.test('[示例] actual 128 objects including orphan/pending (no hidden referenced-only quota), 129th refused',async()=>{
    for(let i=2;i<128;i++)await other.writeOriginal(png,'image/png');
    assert.equal((await readdir(other.fixtureRootForTests())).length,128);await assert.rejects(other.writeOriginal(png,'image/png'),e=>e.statusCode===413);assert.deepEqual(await counts(countFixture.db),[0n,0n,0n]);
  });
  await t.test('[示例] busy close preserves actual FD; changed-root terminal close releases once and cannot bind/reuse or remove another real fixture',async()=>{
    const local=await createFixture(),closedStore=local.evidenceStore,localRoot=closedStore.fixtureRootForTests(),foreignRoot=other.fixtureRootForTests();
    const object=await closedStore.writeOriginal(tiny,'application/pdf'),foreignKeys=(await readdir(foreignRoot)).sort(),sample=foreignKeys[0];
    const sameBytes=await readFile(join(foreignRoot,sample));let closed=false,swap;
    try{
      assert.equal(heldDirectoryCount(localRoot),1);const release=closedStore.beginUploadRequest();
      try{await assert.rejects(local.close(),e=>e.statusCode===409);assert.equal(heldDirectoryCount(localRoot),1);assert(isBoundEvidenceFixture(local.db,closedStore));}
      finally{release();}
      assert.deepEqual(await closedStore.readVerified(object),tiny);
      swap=swapFixtureRoots(localRoot,foreignRoot);
      assert.equal(heldDirectoryCount(swap.parked),1);
      await assert.rejects(local.close(),e=>e.statusCode===503&&/not fully cleaned/.test(e.message));closed=true;
      assert.equal(heldDirectoryCount(swap.parked),0);
      assert.deepEqual((await readdir(localRoot)).sort(),foreignKeys);
      assert.deepEqual(await readFile(join(localRoot,sample)),sameBytes);
      assert(!isBoundEvidenceFixture(local.db,closedStore));assert.throws(()=>EvidenceFixtureStore.isolated(local.db));assert.throws(()=>local.fork());
      await assert.rejects(closedStore.readVerified(object),e=>e.statusCode===503);
      await assert.rejects(closedStore.writeOriginal(tiny,'application/pdf'),e=>e.statusCode===503);
      assert.throws(()=>closedStore.close());assert.throws(()=>bindEvidenceFixture(countFixture.db.forkFixture(),closedStore));
    }finally{
      if(swap)swap.restore();
      if(closed){await unlink(join(localRoot,object.objectKey));rmdirSync(localRoot);}
      else await local.close();
    }
    assert.deepEqual((await readdir(foreignRoot)).sort(),foreignKeys);assert.deepEqual(await readFile(join(foreignRoot,sample)),sameBytes);
    assert.equal(heldDirectoryCount(foreignRoot),1);assert.deepEqual(await counts(countFixture.db),[0n,0n,0n]);
  });
}
const oldRecords=[
  sql`SELECT * FROM organization ORDER BY id`,sql`SELECT * FROM project ORDER BY id`,sql`SELECT * FROM project_profile ORDER BY org_id,project_id`,
  sql`SELECT * FROM customer ORDER BY id`,sql`SELECT * FROM project_customer ORDER BY org_id,project_id,customer_id`,sql`SELECT * FROM master_audit_event ORDER BY id`,sql`SELECT * FROM master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM sku ORDER BY id`,sql`SELECT * FROM sku_unit ORDER BY id`,sql`SELECT * FROM sku_unit_version ORDER BY org_id,sku_id,unit_id,version`,sql`SELECT * FROM project_sku ORDER BY org_id,project_id,sku_id`,sql`SELECT * FROM sku_master_audit_event ORDER BY id`,sql`SELECT * FROM sku_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM supplier ORDER BY id`,sql`SELECT * FROM manufacturer ORDER BY id`,sql`SELECT * FROM project_supplier ORDER BY org_id,project_id,supplier_id`,sql`SELECT * FROM supplier_manufacturer ORDER BY org_id,supplier_id,manufacturer_id`,sql`SELECT * FROM party_master_audit_event ORDER BY id`,sql`SELECT * FROM party_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM warehouse ORDER BY id`,sql`SELECT * FROM warehouse_profile ORDER BY org_id,warehouse_id`,sql`SELECT * FROM project_warehouse ORDER BY org_id,project_id,warehouse_id`,sql`SELECT * FROM warehouse_master_audit_event ORDER BY id`,sql`SELECT * FROM warehouse_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM user_role ORDER BY org_id,user_id,role_code`,sql`SELECT * FROM project_member ORDER BY org_id,user_id,role_code,project_id`,sql`SELECT * FROM warehouse_member ORDER BY org_id,user_id,role_code,warehouse_id`,
  sql`SELECT * FROM posting_event ORDER BY id`,sql`SELECT * FROM journal_event ORDER BY posting_id`,sql`SELECT * FROM journal_line ORDER BY id`,sql`SELECT * FROM idempotency ORDER BY posting_id`,sql`SELECT * FROM outbox ORDER BY posting_id`,sql`SELECT * FROM doc_header ORDER BY id`,sql`SELECT * FROM doc_line ORDER BY id`
];
async function seedPrior(db,p){
  const org=p.org,pid=p.projects.p1,header=uid(),line=uid();
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${header},${org},${pid},'TEST',${'EX_HIST_'+uid()},'APPROVED',1,${p.users.PURCHASER},${p.users.OWNER})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${org},${pid},${header},1)`);
  });
  await recordFoundationPosting(db,{orgId:org,projectId:pid,sourceLineId:line,actorId:p.users.FINANCE,eventKind:'FOUNDATION_TEST',occurrence:uid(),expectedVersion:1,idempotencyKey:uid(),businessDay:'2026-12-30',lines:[{accountCode:'EX_D',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'EX_C',debitCents:'0',creditCents:'9007199254740993'}]});
  return db.transaction(async tx=>{
    const owner=await loadEnabledSubject(tx,org,p.users.OWNER),customer=await executeMasterCommand(tx,owner,'CUSTOMER_CREATE',{},{code:'EX_C',name:'[示例] 客户',status:'ACTIVE'},uid(),uid());
    await executeMasterCommand(tx,owner,'LINK_CREATE',{projectId:pid},{customerId:customer.customerId,...active},uid(),uid());
    const sku=await executeSkuCommand(tx,owner,'SKU_CREATE',{},{code:'EX_S',name:'[示例] 商品',spec:'[示例]规格',status:'ACTIVE',baseUnitCode:'KG',baseUnitName:'千克',baseUnitEffectiveFrom:'2000-01-01'},uid(),uid());
    const unit=await executeSkuCommand(tx,owner,'UNIT_CREATE',{skuId:sku.skuId},{code:'CASE',name:'[示例]箱',status:'ACTIVE',effectiveFrom:'2000-01-01',numerator:'12',denominator:'1'},uid(),uid());
    await executeSkuCommand(tx,owner,'LINK_CREATE',{projectId:pid},{skuId:sku.skuId,...active},uid(),uid());
    const supplier=await executePartyCommand(tx,owner,'SUPPLIER_CREATE',{},{code:'EX_P',name:'[示例]供应商',status:'ACTIVE'},uid(),uid()),factory=await executePartyCommand(tx,owner,'MANUFACTURER_CREATE',{},{code:'EX_M',name:'[示例]厂家',status:'ACTIVE'},uid(),uid());
    await executePartyCommand(tx,owner,'PROJECT_LINK_CREATE',{projectId:pid},{supplierId:supplier.supplierId,...active},uid(),uid());await executePartyCommand(tx,owner,'CHANNEL_LINK_CREATE',{supplierId:supplier.supplierId},{manufacturerId:factory.manufacturerId,...active},uid(),uid());
    const wh=await executeWarehouseCommand(tx,owner,'WAREHOUSE_CREATE',{},{code:'EX_W',name:'[示例]仓',...active},uid(),uid());await executeWarehouseCommand(tx,owner,'LINK_CREATE',{projectId:pid},{warehouseId:wh.warehouseId,...active},uid(),uid());
    for(const r of ['PURCHASER','WAREHOUSE','FINANCE','SALESPERSON'])await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${p.users[r]},${r},${wh.warehouseId})`);
    return {skuId:sku.skuId,unitId:unit.unitId,supplierId:supplier.supplierId,manufacturerId:factory.manufacturerId,warehouseId:wh.warehouseId};
  });
}
export async function runEvidenceUpgrade(t,fixture){
  const {db,evidenceStore}=fixture,p=seedPlan(false),pid=p.projects.p1,roles=Object.keys(p.users),versions={},tokens=[];let ep;
  t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
  const prior=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(prior.length,7);assert.equal(prior[6].migration_name,'20261230000700_core_warehouse_master');
  await seed(db,p);const data=await seedPrior(db,p);await passwords(db,p);
  const snapshot=()=>Promise.all(oldRecords.map(q=>db.read(q))),before=await snapshot();
  assert(before.every(rows=>rows.length>0));const service=AuthSessions.fixture(db,CONFIRM,randomBytes(32));
  for(const role of roles){versions[role]=(await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.users[role]))).authVersion;
    for(const ch of ['WEB','MINI']){
      const result=await service.login(ch,{orgCode:orgCode(role),login:loginName(role),password:p.passwords[role]},{requestId:uid(),ip:'127.0.0.1'});
      assert.equal(result.kind,'ok');assert.equal((await service.identity(ch,result.token)).userId,p.users[role]);tokens.push({role,ch,...result});
    }
  }
  await fixture.migrate();const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(after.length,8);assert.equal(after[7].migration_name,'20261230000800_core_evidence_attachment');assert.deepEqual(after.slice(0,7),prior);
  assert.deepEqual(await snapshot(),before);assert.deepEqual(await counts(db),[0n,0n,0n]);assert.deepEqual(await readdir(evidenceStore.fixtureRootForTests()),[]);
  const affected=['OWNER','PURCHASER','MIXED'];
  for(const r of roles)assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.users[r]))).authVersion,versions[r]+(affected.includes(r)?1n:0n));
  for(const token of tokens){if(affected.includes(token.role))await assert.rejects(service.identity(token.ch,token.token),e=>e.statusCode===401);else assert.equal((await service.identity(token.ch,token.token)).userId,p.users[token.role]);}
  ep=await server(service,evidenceStore);
  const master='/api/v1/core/master/projects/'+pid;
  for(const role of ['OWNER','PURCHASER'])for(const ch of ['WEB','MINI']){
    const old=tokens.find(x=>x.role===role&&x.ch===ch),oldHeader=ch==='WEB'?{cookie:'__Host-xph_session='+old.token+'; __Host-xph_csrf='+old.csrf}:{authorization:'Bearer '+old.token};
    await expect(http(ep,'GET',master+'/warehouses/'+data.warehouseId,oldHeader),401);
    const login=await http(ep,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:ep.origin}:{},{orgCode:orgCode(role),login:loginName(role),password:p.passwords[role]}),result=ok(login);
    const auth=ch==='WEB'?{cookie:cookie(login.res).cookie}:{authorization:'Bearer '+result.accessToken};
    assert.equal(ok(await http(ep,'GET',master+'/skus/'+data.skuId+'/units/'+data.unitId+'/conversion?qtyE3=2500&expectedUnitVersion=1',auth)).baseQtyE3,'30000');
    assert.equal(ok(await http(ep,'GET',master+'/suppliers/'+data.supplierId+'/manufacturers/'+data.manufacturerId,auth)).item.manufacturerId,data.manufacturerId);
    assert.equal(ok(await http(ep,'GET',master+'/warehouses/'+data.warehouseId,auth)).item.warehouseId,data.warehouseId);
  }
  await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),after);assert.deepEqual(await snapshot(),before);assert.deepEqual(await counts(db),[0n,0n,0n]);
}
