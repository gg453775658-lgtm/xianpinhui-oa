import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {readFile,writeFile,unlink,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ACTION_CODES,ROLE_CODES,definition,sql,fieldBigInt,loadEnabledSubject,recordFoundationPosting,executeMasterCommand,executeSkuCommand,executePartyCommand,executeWarehouseCommand,buildEvidenceManifest,reconcileEvidenceFixture,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {setFixturePassword} from '../../packages/db/dist/fixture.js';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),sha=b=>createHash('sha256').update(b).digest('hex');
const roles=[...ROLE_CODES,'BUYER2','ADMIN2','DUAL','MIXED','NO_SCOPE','FOREIGN_OWNER','FOREIGN_BUYER','NOROLE'];
const act={status:'ACTIVE',validFrom:'2000-01-01',validUntilExclusive:null};
const root=p=>'/api/v1/core/projects/'+p+'/evidence-records',rawRoot=p=>'/api/v1/core/projects/'+p+'/evidence-attachments';
const master=p=>'/api/v1/core/master/projects/'+p;
const format=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function localDay(delta=0){const day=format.format(new Date());return new Date(new Date(day+'T00:00:00Z').valueOf()+delta*86400000).toISOString().slice(0,10);}
function syntheticPdf(){
  const parts=['%PDF-1.4\n% EXAMPLE ONLY\n'],offsets=[];
  for(const [i,val] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>'].entries()){
    offsets.push(Buffer.byteLength(parts.join('')));parts.push((i+1)+' 0 obj\n'+val+'\nendobj\n');
  }
  const at=Buffer.byteLength(parts.join(''));parts.push('xref\n0 4\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');return Buffer.from(parts.join(''));
}
const bytes=syntheticPdf();
const ids=keys=>Object.fromEntries(keys.map(k=>[k,u()]));
function fixturePlan(){
  return {org:u(),foreign:u(),projects:ids(['p1','p2','pool','overhead','unknown','future','past','foreign']),people:ids(roles),
    passwords:Object.fromEntries(roles.map(r=>[r,randomBytes(24).toString('base64url')])),
    supplier:ids(['s1','s2','s3','s4','foreign']),factory:ids(['m1','m2']),sku:ids(['k1','k2']),unit:ids(['base1','base2','case1']),warehouse:u()};
}
function org(p,r){return r.startsWith('FOREIGN_')?p.foreign:p.org;}
function orgCode(r){return r.startsWith('FOREIGN_')?'EX_CERT_FOREIGN':'EX_CERT';}
function loginName(r){return 'example_cert_'+r.toLowerCase();}
async function seed(db,p){
  const pr=p.projects;
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${p.org},'EX_CERT'),(${p.foreign},'EX_CERT_FOREIGN')`);
    for(const [k,id] of Object.entries(pr)){
      const o=k==='foreign'?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${id},${o},${'EX_'+k.toUpperCase()})`);
      if(k!=='unknown')await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version)
        VALUES(${o},${id},${'[示例] '+k},${k==='overhead'?'OVERHEAD':k==='pool'?'COMMON_POOL':'BUSINESS'},'ACTIVE',${k==='future'?'9999-01-01':'2000-01-01'},${k==='past'?'2001-01-01':null},1)`);
    }
    for(const [r,id] of Object.entries(p.people)){
      const o=org(p,r);await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${id},${o},${loginName(r)},1)`);
      const assigned=r==='BUYER2'||r==='NO_SCOPE'||r==='FOREIGN_BUYER'?['PURCHASER']:r==='ADMIN2'?['ADMIN']:r==='FOREIGN_OWNER'?['OWNER']:r==='DUAL'||r==='MIXED'?['PURCHASER','ADMIN']:r==='NOROLE'?[]:[r];
      for(const role of assigned){
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${o},${id},${role})`);
        if(role==='OWNER')continue;
        const grants=r==='FOREIGN_BUYER'?[pr.foreign]:r==='NO_SCOPE'||r==='ADMIN2'||r==='MIXED'&&role==='PURCHASER'?[pr.p2]:
          r==='MIXED'&&role==='ADMIN'?[pr.p1]:r==='DUAL'?[pr.p1]:[pr.p1,pr.p2,pr.pool,pr.overhead,pr.unknown,pr.future,pr.past];
        for(const project of grants)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${o},${id},${role},${project})`);
      }
    }
    for(const [k,id] of Object.entries(p.supplier)){
      await tx.execute(sql`INSERT INTO supplier(id,org_id,code,name,status,version) VALUES(${id},${k==='foreign'?p.foreign:p.org},${'EX_'+k.toUpperCase()},${'[示例] '+k},'ACTIVE',1)`);
    }
    for(const [k,id] of Object.entries(p.factory))await tx.execute(sql`INSERT INTO manufacturer(id,org_id,code,name,status,version) VALUES(${id},${p.org},${'EX_'+k.toUpperCase()},${'[示例] '+k},'ACTIVE',1)`);
    for(const [project,supplier] of [[pr.p1,p.supplier.s1],[pr.p1,p.supplier.s2],[pr.p1,p.supplier.s3],[pr.p2,p.supplier.s1],[pr.p2,p.supplier.s2],[pr.pool,p.supplier.s1],[pr.future,p.supplier.s1],[pr.past,p.supplier.s1],[pr.foreign,p.supplier.foreign]]){
      await tx.execute(sql`INSERT INTO project_supplier(org_id,project_id,supplier_id,status,valid_from,valid_until_exclusive,version) VALUES(${project===pr.foreign?p.foreign:p.org},${project},${supplier},'ACTIVE','2000-01-01',NULL,1)`);
    }
    for(const [supplier,factory] of [[p.supplier.s1,p.factory.m1],[p.supplier.s1,p.factory.m2],[p.supplier.s2,p.factory.m1]])await tx.execute(sql`INSERT INTO supplier_manufacturer(org_id,supplier_id,manufacturer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${supplier},${factory},'ACTIVE','2000-01-01',NULL,1)`);
    for(const [sku,unit,k] of [[p.sku.k1,p.unit.base1,'EX_K1'],[p.sku.k2,p.unit.base2,'EX_K2']]){
      await tx.execute(sql`INSERT INTO sku(id,org_id,code,name,spec,status,version,base_unit_id,base_version) VALUES(${sku},${p.org},${k},${'[示例] '+k},'','ACTIVE',1,${unit},1)`);
      await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${unit},${p.org},${sku},'KG','千克','ACTIVE',1,1)`);
      await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${p.org},${sku},${unit},1,'2000-01-01',1,1)`);
    }
    await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${p.unit.case1},${p.org},${p.sku.k1},'CASE','[示例] 箱','ACTIVE',1,1)`);
    await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${p.org},${p.sku.k1},${p.unit.case1},1,'2000-01-01',12,1)`);
    for(const [project,sku] of [[pr.p1,p.sku.k1],[pr.p1,p.sku.k2],[pr.p2,p.sku.k1],[pr.p2,p.sku.k2],[pr.pool,p.sku.k1]])await tx.execute(sql`INSERT INTO project_sku(org_id,project_id,sku_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${project},${sku},'ACTIVE','2000-01-01',NULL,1)`);
    await tx.execute(sql`INSERT INTO warehouse(id,org_id,code) VALUES(${p.warehouse},${p.org},'EX_CERT_W')`);
    await tx.execute(sql`INSERT INTO warehouse_profile(org_id,warehouse_id,name,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${p.warehouse},'[示例] 仓','ACTIVE','2000-01-01',NULL,1)`);
    await tx.execute(sql`INSERT INTO project_warehouse(org_id,project_id,warehouse_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${pr.p1},${p.warehouse},'ACTIVE','2000-01-01',NULL,1)`);
    for(const r of ['PURCHASER','WAREHOUSE','FINANCE','SALESPERSON'])await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.people[r]},${r},${p.warehouse})`);
  });
}
async function credentials(db,p,who=roles){for(const r of who)await setFixturePassword(db,CONFIRM,org(p,r),p.people[r],p.passwords[r]);}
async function endpoint(service,store){
  const temp=createServer();await new Promise((yes,no)=>{temp.once('error',no);temp.listen(0,'127.0.0.1',yes);});
  const port=temp.address().port;await new Promise((yes,no)=>temp.close(e=>e?no(e):yes()));
  const origin='http://127.0.0.1:'+port,app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin},fixtureEvidence:store});
  try{await app.listen({host:'127.0.0.1',port});}catch(e){await app.close();throw e;}return {app,origin};
}
async function http(ep,method,path,headers={},body){
  const init={method,headers:{...headers}};
  if(body!==undefined){if(Buffer.isBuffer(body))init.body=body;else{init.headers['content-type']??='application/json';init.body=JSON.stringify(body);}}
  const res=await fetch(ep.origin+path,init),data=res.headers.get('content-type')?.startsWith('application/json')?await res.json():Buffer.from(await res.arrayBuffer());
  assert.equal(res.headers.get('cache-control'),'no-store');if(!Buffer.isBuffer(data))assert.equal(res.headers.get('x-request-id'),data.requestId);
  return {status:res.status,data,res};
}
function ok(r){assert.equal(r.status,200,Buffer.isBuffer(r.data)?'unexpected binary':JSON.stringify(r.data));return r.data;}
async function expect(p,status){const r=await p;assert.equal(r.status,status,Buffer.isBuffer(r.data)?'unexpected binary':JSON.stringify(r.data));return r;}
function cookie(r){
  const lines=r.res.headers.getSetCookie(),session=lines.find(x=>x.startsWith('__Host-xph_session=')),csrf=lines.find(x=>x.startsWith('__Host-xph_csrf='));assert(session&&csrf&&session.includes('HttpOnly')&&session.includes('Secure')&&session.includes('SameSite=Strict'));
  return {cookie:session.split(';')[0]+'; '+csrf.split(';')[0],csrf:csrf.split(';')[0].slice('__Host-xph_csrf='.length)};
}
async function signIn(ep,p,r,ch){
  const response=await http(ep,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:ep.origin}:{},{orgCode:orgCode(r),login:loginName(r),password:p.passwords[r]});
  const result=ok(response);return ch==='WEB'?cookie(response):result.accessToken;
}
function hToken(token,ch,ep,write){
  return ch==='WEB'?{cookie:token.cookie,...(write?{origin:ep.origin,'x-csrf-token':token.csrf}:{})}:{authorization:'Bearer '+token};
}
async function rawUpload(ep,headers,project){return ok(await http(ep,'POST',rawRoot(project),{...headers,'content-type':'application/pdf','idempotency-key':u()},bytes));}
function doc(a,extra={}){return {attachmentId:a,documentNo:'[示例] DOC-'+u(),issuer:'[示例] 签发方',issuedOn:'2020-01-02',validFrom:'2020-01-01',endDate:'2099-12-31',endBoundary:'INCLUSIVE_DATE',applicableScope:'[示例] 仅本证据适用范围',...extra};}
function supplierRecord(p,a,s=p.supplier.s1,extra={}){return {scopeKind:'SUPPLIER_SUBJECT',type:'BUSINESS_LICENSE',supplierId:s,...doc(a),...extra};}
function manufacturerRecord(p,a,type='SC_LICENSE',s=p.supplier.s1,m=p.factory.m1,extra={}){return {scopeKind:'MANUFACTURER_SUBJECT',type,supplierId:s,manufacturerId:m,...doc(a),...extra};}
function batchRecord(p,a,type='INSPECTION_REPORT',s=p.supplier.s1,m=p.factory.m1,sku=p.sku.k1,batch='EX-BATCH-A',production='2020-01-01',extra={}){return {scopeKind:'PRODUCTION_BATCH',type,supplierId:s,manufacturerId:m,skuId:sku,batchNo:batch,productionDate:production,...doc(a),...extra};}
const pathVersion=(project,record,version)=>root(project)+'/'+record+'/versions/'+version;
const detailPath=(project,record)=>root(project)+'/'+record;
async function counts(db){
  return Promise.all([sql`SELECT COUNT(*) AS n FROM evidence_record`,sql`SELECT COUNT(*) AS n FROM evidence_version`,sql`SELECT COUNT(*) AS n FROM evidence_event`,sql`SELECT COUNT(*) AS n FROM evidence_command`,sql`SELECT COUNT(*) AS n FROM evidence_download_audit`].map(async q=>fieldBigInt((await db.read(q))[0].n)));
}
const delta=(after,before)=>after.map((v,i)=>v-before[i]);
async function bytesCheck(r,id){
  assert.equal(r.status,200);assert(Buffer.isBuffer(r.data));assert.deepEqual(r.data,bytes);assert.equal(r.res.headers.get('content-type'),'application/octet-stream');assert.equal(r.res.headers.get('content-disposition'),'attachment; filename="evidence-record-'+id+'.bin"');assert.equal(r.res.headers.get('x-content-type-options'),'nosniff');
}
async function triggerFailure(db,kind,enable){
  assert(['command','download'].includes(kind));
  const q=kind==='command'?(db.dialect==='sqlite'?(enable?sql`CREATE TRIGGER ex_fail_cert_command BEFORE INSERT ON evidence_command BEGIN SELECT RAISE(ABORT,'example failure'); END`:sql`DROP TRIGGER ex_fail_cert_command`):
    (enable?sql`CREATE TRIGGER ex_fail_cert_command BEFORE INSERT ON evidence_command FOR EACH ROW EXECUTE FUNCTION ex_fail_cert()`:sql`DROP TRIGGER ex_fail_cert_command ON evidence_command`)):
    (db.dialect==='sqlite'?(enable?sql`CREATE TRIGGER ex_fail_cert_download BEFORE INSERT ON evidence_download_audit BEGIN SELECT RAISE(ABORT,'example failure'); END`:sql`DROP TRIGGER ex_fail_cert_download`):
    (enable?sql`CREATE TRIGGER ex_fail_cert_download BEFORE INSERT ON evidence_download_audit FOR EACH ROW EXECUTE FUNCTION ex_fail_cert()`:sql`DROP TRIGGER ex_fail_cert_download ON evidence_download_audit`));
  await db.transaction(async tx=>{
    if(db.dialect==='postgres'&&enable)await tx.execute(sql`CREATE FUNCTION ex_fail_cert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example failure'; END; $$`);
    await tx.execute(q);if(db.dialect==='postgres'&&!enable)await tx.execute(sql`DROP FUNCTION ex_fail_cert()`);
  });
}
function pauseRead(store){
  const proto=Object.getPrototypeOf(store),original=proto.readVerified;let reached,resume;
  const seen=Promise.race([new Promise(r=>{reached=r;}),wait(20000,undefined,{ref:false}).then(()=>{throw new Error('real attachment read checkpoint not reached');})]);
  const gate=new Promise(r=>{resume=r;});proto.readVerified=async function(...args){const result=await original.apply(this,args);if(this===store){reached();await gate;}return result;};
  return {seen,resume,restore(){proto.readVerified=original;resume();}};
}
async function changeProject(db,p,project,status){await db.transaction(tx=>tx.execute(sql`UPDATE project_profile SET status=${status},version=version+1 WHERE org_id=${p.org} AND project_id=${project}`));}
async function roleScope(db,p,role,project,restore){
  const name=role==='ADMIN'?'ADMIN':'PURCHASER',user=p.people[role];
  await db.transaction(tx=>restore?tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${user},${name},${project})`):
    tx.execute(sql`DELETE FROM project_member WHERE org_id=${p.org} AND user_id=${user} AND role_code=${name} AND project_id=${project}`));
}
async function attachmentRow(db,a){return (await db.read(sql`SELECT * FROM attachment WHERE id=${a}`))[0];}
async function cloneAttachmentRefs(target,manifest){
  await target.db.transaction(async tx=>{for(const a of manifest.objects)await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status)
    VALUES(${a.id},${a.orgId},${a.projectId},${a.uploaderId},${a.objectKey},${a.sha256},${a.byteLength},${a.mime},${BigInt(a.createdMs)},'UNVERIFIED')`);});
}
/** Synthetic reference rows in an independently restored DB, not a general data-copy/backup tool. */
async function cloneRegisterRefs(source,target){
  const records=await source.db.read(sql`SELECT * FROM evidence_record ORDER BY org_id,project_id,id`),versions=await source.db.read(sql`SELECT * FROM evidence_version ORDER BY org_id,project_id,record_id,version`),events=await source.db.read(sql`SELECT * FROM evidence_event ORDER BY org_id,project_id,record_id,revision`);
  await target.db.transaction(async tx=>{
    for(const r of records)await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version)
      VALUES(${r.id},${r.org_id},${r.project_id},${r.source_supplier_id},${r.scope_kind},${r.type},${r.manufacturer_id},${r.sku_id},${r.batch_no},${r.production_date},1)`);
    for(const e of events){
      if(e.operation==='VERSION_CREATED'){
        const v=versions.find(x=>x.org_id===e.org_id&&x.project_id===e.project_id&&x.record_id===e.record_id&&fieldBigInt(x.version)===fieldBigInt(e.version));assert(v);
        await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope)
          VALUES(${v.org_id},${v.project_id},${v.record_id},${fieldBigInt(v.version)},${v.maker_id},${v.attachment_id},${fieldBigInt(v.created_revision)},${v.document_no},${v.issuer},${v.issued_on},${v.valid_from},${v.end_date},${v.end_boundary},${v.end_exclusive},${v.applicable_scope})`);
      }
      await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms)
        VALUES(${e.org_id},${e.project_id},${e.record_id},${fieldBigInt(e.version)},${fieldBigInt(e.revision)},${e.actor_id},${e.request_id},${e.operation},${e.before_state},${e.after_state},${e.reason},${fieldBigInt(e.occurred_ms)})`);
    }
  });
}
export async function runRegisterSuite(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=fixturePlan(),pr=p.projects,rate=randomBytes(32),web={},mini={},attachments={};let one,two,target,lic,dual,submittedForReject,licBody,licCreateKey,licSubmitKey;
  const authNow=Date.now();
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();if(target)await target.close();}finally{await fixture.close();}});
  const auth=(role,ch='WEB',ep=one,write=false)=>hToken(ch==='WEB'?web[role]:mini[role],ch,ep,write);
  async function login(role,ch){const token=await signIn(one,p,role,ch);if(ch==='WEB')web[role]=token;else mini[role]=token;assert.equal(ok(await http(one,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',auth(role,ch))).userId,p.people[role]);}
  const get=(role,path,ch='WEB',ep=one,extra={})=>http(ep,'GET',path,{...auth(role,ch,ep),...extra});
  const post=(role,path,body,key=u(),ch='WEB',ep=one,extra={})=>http(ep,'POST',path,{...auth(role,ch,ep,true),'idempotency-key':key,...extra},body);
  const create=(role,project,body,key=u(),ch='WEB',ep=one)=>post(role,root(project),body,key,ch,ep);
  const append=(role,project,r,body,key=u(),ch='WEB',ep=one)=>post(role,detailPath(project,r)+'/versions',body,key,ch,ep);
  const action=(role,project,r,v,op,revision,reason,key=u(),ch='WEB',ep=one)=>post(role,pathVersion(project,r,v)+'/'+op,{expectedRevision:String(revision),...(reason===undefined?{}:{reason})},key,ch,ep);
  const receipt=(r,version,revision,operation)=>{const a=ok(r);assert.equal(a.version,String(version));assert.equal(a.revision,String(revision));assert.equal(a.operation,operation);assert.deepEqual(Object.keys(a).sort(),['recordId','version','revision','operation','replayed','requestId'].sort());return a;};
  await t.test('[示例] real 00900 migration, exact action catalog, default closed, six real roles Web/Mini and genuine original files',async()=>{
    const history=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);assert.equal(history.length,29);assert.equal(history[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(history[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(history[26].migration_name,'20261230002700_core_inventory_count');assert.equal(history[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(history[24].migration_name,'20261230002500_smart_text_intake');assert.equal(history[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(history[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(history[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(history[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(history[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(history[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(history[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(history[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(history[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(history[14].migration_name,'20261230001500_core_customer_grade');assert.equal(history[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(history[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(history[11].migration_name,'20261230001200_core_receipt_arrival');assert.equal(history[10].migration_name,'20261230001100_core_feature_configuration');assert.equal(history[7].migration_name,'20261230000800_core_evidence_attachment');assert.equal(history[8].migration_name,'20261230000900_core_evidence_register_review');assert.equal(history[9].migration_name,'20261230001000_core_purchase_order');
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    const edges=(await db.read(sql`SELECT role_code,permission_code FROM role_permission`)).map(r=>r.role_code+':'+r.permission_code).sort();
    assert.deepEqual(edges,ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());assert.deepEqual(edges.filter(x=>x.endsWith(':evidence.record.read')),['ADMIN:evidence.record.read','OWNER:evidence.record.read','PURCHASER:evidence.record.read']);
    assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n]);await seed(db,p);await credentials(db,p);
    const plain=buildApp();try{assert.equal((await plain.inject({method:'GET',url:root(pr.p1)})).statusCode,404);}finally{await plain.close();}
    const service=AuthSessions.fixture(db,CONFIRM,rate,()=>authNow),fork=AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>authNow);
    const noStore=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:'http://127.0.0.1:19000'}});try{assert.equal((await noStore.inject({method:'GET',url:root(pr.p1)})).statusCode,404);}finally{await noStore.close();}
    one=await endpoint(service,store);two=await endpoint(fork,store);
    for(const r of ROLE_CODES)for(const ch of ['WEB','MINI'])await login(r,ch);
    for(const r of roles.filter(r=>!ROLE_CODES.includes(r)))await login(r,'MINI');
    for(const [role,project,key] of [['PURCHASER',pr.p1,'p1'],['PURCHASER',pr.p2,'p2'],['PURCHASER',pr.pool,'pool'],['BUYER2',pr.p1,'b2'],['DUAL',pr.p1,'dual'],['FOREIGN_BUYER',pr.foreign,'foreign']]){
      const a=await rawUpload(two,auth(role,'MINI',two,true),project);attachments[key]=a.id;assert.equal(a.status,'UNVERIFIED');assert.equal(a.sha256,sha(bytes));
    }
    for(const r of ['FINANCE','WAREHOUSE','SALESPERSON'])for(const ch of ['WEB','MINI'])await expect(get(r,root(pr.p1),ch),404);
    await expect(get('NO_SCOPE',root(pr.p1),'MINI'),404);await expect(get('NOROLE',root(pr.p1),'MINI'),404);
    await expect(get('FOREIGN_OWNER',root(pr.p1),'MINI'),404);
    await expect(create('OWNER',pr.p1,supplierRecord(p,attachments.p1)),404);
  });
  await t.test('[示例] supplier license draft private, maker submit, independent actual ADMIN, owner supervision only, bound download audit/no raw access',async()=>{
    const b=licBody=supplierRecord(p,attachments.p1),key=licCreateKey=u();
    lic=receipt(await create('PURCHASER',pr.p1,b,key),1,1,'VERSION_CREATED');const rid=lic.recordId;
    assert.deepEqual(delta(await counts(db),[0n,0n,0n,0n,0n]),[1n,1n,1n,1n,0n]);
    const own=ok(await get('PURCHASER',detailPath(pr.p1,rid),'MINI',two));assert.equal(own.reviewState,'DRAFT');assert.equal(own.dateState,'CURRENT_PERIOD');assert.equal(own.endExclusive,'2100-01-01');assert.equal(own.notFoodSafetyApproval,true);assert.equal(own.physicalIntegrityNotRechecked,true);assert.equal(own.attachmentSha256,sha(bytes));assert.equal(own.isLatestVersion,true);
    assert(!('objectKey'in own)&&!('path'in own)&&!('qualified'in own)&&!('cost'in own));
    assert.equal(ok(await get('OWNER',root(pr.p1))).total,'1');assert.equal(ok(await get('ADMIN',root(pr.p1))).total,'0');assert.equal(ok(await get('BUYER2',root(pr.p1),'MINI')).total,'0');
    for(const r of ['ADMIN','BUYER2','MIXED']){await expect(get(r,detailPath(pr.p1,rid),'MINI'),404);await expect(get(r,pathVersion(pr.p1,rid,'1')+'/download','MINI'),404);}
    await expect(action('BUYER2',pr.p1,rid,1,'submit',1,undefined,u(),'MINI'),404);
    await expect(action('ADMIN',pr.p1,rid,1,'approve',1),404);
    assert.equal(receipt(await create('PURCHASER',pr.p1,b,key,'MINI',two),1,1,'VERSION_CREATED').replayed,true);
    await expect(create('PURCHASER',pr.p1,{...b,documentNo:'[示例] changed'},key),409);
    const subKey=licSubmitKey=u();receipt(await action('PURCHASER',pr.p1,rid,1,'submit',1,undefined,subKey,'MINI'),1,2,'SUBMITTED');
    assert.equal(receipt(await action('PURCHASER',pr.p1,rid,1,'submit',1,undefined,subKey,'WEB',two),1,2,'SUBMITTED').replayed,true);
    await expect(action('OWNER',pr.p1,rid,1,'approve',2),404);
    await expect(action('PURCHASER',pr.p1,rid,1,'approve',2),404);
    await expect(action('ADMIN2',pr.p1,rid,1,'approve',2,undefined,u(),'MINI'),404);
    const afterSub=ok(await get('ADMIN',detailPath(pr.p1,rid)));assert.equal(afterSub.reviewState,'SUBMITTED');assert.equal(afterSub.revision,'2');
    const before=await counts(db);
    for(const channel of ['WEB','MINI'])await bytesCheck(await get('ADMIN',pathVersion(pr.p1,rid,'1')+'/download',channel,two),rid);
    assert.deepEqual(delta(await counts(db),before),[0n,0n,0n,0n,2n]);
    assert.equal(ok(await get('BUYER2',detailPath(pr.p1,rid),'MINI')).reviewState,'SUBMITTED');
    await expect(get('BUYER2',pathVersion(pr.p1,rid,1)+'/download','MINI'),404);
    await expect(get('ADMIN',rawRoot(pr.p1)+'/'+attachments.p1+'/download'),404);
    await expect(get('ADMIN',pathVersion(pr.p1,rid,1)+'/download?attachmentId='+attachments.p1),400);
    await expect(get('ADMIN',pathVersion(pr.p1,rid,1)+'/download','WEB',one,{range:'bytes=0-3'}),400);
    const head=await fetch(one.origin+pathVersion(pr.p1,rid,1)+'/download',{method:'HEAD',headers:auth('ADMIN')});assert.equal(head.status,404);
    const reviewKey=u();receipt(await action('ADMIN',pr.p1,rid,1,'approve',2,undefined,reviewKey,'WEB',two),1,3,'APPROVED');
    assert.equal(receipt(await action('ADMIN',pr.p1,rid,1,'approve',2,undefined,reviewKey,'MINI'),1,3,'APPROVED').replayed,true);
    const decided=ok(await get('OWNER',detailPath(pr.p1,rid)));assert.equal(decided.reviewState,'APPROVED');assert.equal(decided.decidedBy,p.people.ADMIN);assert.equal(decided.notFoodSafetyApproval,true);
    await bytesCheck(await get('OWNER',pathVersion(pr.p1,rid,1)+'/download'),rid);
    dual=receipt(await create('DUAL',pr.p1,supplierRecord(p,attachments.dual,p.supplier.s2),u(),'MINI'),1,1,'VERSION_CREATED');
    receipt(await action('DUAL',pr.p1,dual.recordId,1,'submit',1,undefined,u(),'MINI'),1,2,'SUBMITTED');
    await expect(action('DUAL',pr.p1,dual.recordId,1,'approve',2,undefined,u(),'MINI'),404);
    receipt(await action('ADMIN',pr.p1,dual.recordId,1,'approve',2),1,3,'APPROVED');
  });
  await t.test('[示例] separate subject types, exact actual channel/SKU/batch scope and same-project production-date conflict without cross-project oracle',async()=>{
    const m=receipt(await create('PURCHASER',pr.p1,manufacturerRecord(p,attachments.p1),u(),'MINI'),1,1,'VERSION_CREATED');
    const mb=receipt(await create('PURCHASER',pr.p1,manufacturerRecord(p,attachments.p1,'BUSINESS_LICENSE'),u(),'WEB'),1,1,'VERSION_CREATED');assert.notEqual(m.recordId,mb.recordId);
    const b1=receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1),u(),'WEB'),1,1,'VERSION_CREATED');
    const b2=receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'CONFORMITY_CERTIFICATE'),u(),'MINI'),1,1,'VERSION_CREATED');assert.notEqual(b1.recordId,b2.recordId);
    const before=await counts(db);
    for(const invalid of [
      supplierRecord(p,attachments.p1,p.supplier.s1,{type:'SC_LICENSE'}),supplierRecord(p,attachments.p1,p.supplier.s1,{manufacturerId:p.factory.m1}),
      manufacturerRecord(p,attachments.p1,'INSPECTION_REPORT'),manufacturerRecord(p,attachments.p1,'SC_LICENSE',p.supplier.s1,p.factory.m1,{skuId:p.sku.k1}),
      batchRecord(p,attachments.p1,'BUSINESS_LICENSE'),batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-BATCH-A','2020-01-01',{batchNo:null}),
    ])await expect(create('PURCHASER',pr.p1,invalid),422);
    await expect(create('PURCHASER',pr.p1,manufacturerRecord(p,attachments.p1,'SC_LICENSE',p.supplier.s3)),404);
    await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.p1,p.supplier.s4)),404);
    await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.p1,p.supplier.foreign)),404);
    await expect(create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,u())),404);
    await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.b2,p.supplier.s3)),404);
    await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.foreign,p.supplier.s3)),404);
    await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.p2,p.supplier.s3)),404);
    for(const project of [pr.overhead,pr.unknown,pr.future,pr.past,pr.foreign,u()])await expect(create('PURCHASER',project,supplierRecord(p,attachments.p1)),404);
    await expect(create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'CONFORMITY_CERTIFICATE',p.supplier.s2,p.factory.m1,p.sku.k1,'EX-BATCH-A','2019-12-31')),422);
    await expect(create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-BATCH-A','2019-12-31')),422);
    await expect(create('PURCHASER',pr.p1,batchRecord(p,attachments.p1)),409);
    assert.deepEqual(await counts(db),before);
    receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s2,p.factory.m1,p.sku.k1,'EX-BATCH-A','2020-01-01')),1,1,'VERSION_CREATED');
    receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m2,p.sku.k1,'EX-BATCH-A','2019-12-31')),1,1,'VERSION_CREATED');
    receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k2,'EX-BATCH-A','2019-12-31')),1,1,'VERSION_CREATED');
    receipt(await create('PURCHASER',pr.p2,batchRecord(p,attachments.p2,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-BATCH-A','2019-12-31')),1,1,'VERSION_CREATED');
    receipt(await create('PURCHASER',pr.pool,batchRecord(p,attachments.pool)),1,1,'VERSION_CREATED');
    const conflict=await Promise.all([
      create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-BATCH-RACE','2020-01-01'),u(),'WEB',one),
      create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'CONFORMITY_CERTIFICATE',p.supplier.s2,p.factory.m1,p.sku.k1,'EX-BATCH-RACE','2019-12-31'),u(),'MINI',two),
    ]);
    assert.deepEqual(conflict.map(x=>x.status).sort(),[200,422]);
    assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM evidence_record WHERE org_id=${p.org} AND project_id=${pr.p1} AND batch_no='EX-BATCH-RACE'`))[0].n),1n);
    const first=ok(await get('OWNER',root(pr.p1)+'?limit=1&type=INSPECTION_REPORT'));assert.equal(first.items.length,1);
    const next=ok(await get('OWNER',root(pr.p1)+'?limit=200&type=INSPECTION_REPORT&after='+first.items[0].id,'MINI',two));assert.equal(next.total,first.total);assert.equal(Number(first.total),1+next.items.length);
    await expect(get('OWNER',root(pr.p1)+'?limit=201'),400);await expect(get('OWNER',root(pr.p1)+'?type=unknown'),400);
    await expect(get('OWNER',detailPath(pr.p1,b1.recordId)+'?version=1'),400);
  });
  await t.test('[示例] strict unknown/partial expiry, actual inclusive leap conversion, future non-current approval, expired cannot submit or approve',async sub=>{
    const late=localDay(1),day=localDay(),past=localDay(-1),later=localDay(30);
    const unknow=receipt(await create('PURCHASER',pr.p1,manufacturerRecord(p,attachments.p1,'BUSINESS_LICENSE',p.supplier.s2,p.factory.m1,{issuedOn:null,validFrom:null,endDate:'2099-12-31',endBoundary:null})),1,1,'VERSION_CREATED');
    const uView=ok(await get('PURCHASER',detailPath(pr.p1,unknow.recordId)));assert.equal(uView.dateState,'UNKNOWN');assert.equal(uView.endDate,'2099-12-31');assert.equal(uView.endExclusive,null);
    await expect(action('PURCHASER',pr.p1,unknow.recordId,1,'submit',1),422);
    const {issuedOn:unused,...missingIssued}=manufacturerRecord(p,attachments.p1,'SC_LICENSE',p.supplier.s2,p.factory.m1);assert(unused);
    await expect(create('PURCHASER',pr.p1,missingIssued),400);
    const draft=receipt(await append('PURCHASER',pr.p1,unknow.recordId,{expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1,{issuedOn:day,validFrom:late,endDate:later,endBoundary:'EXCLUSIVE_DATE'})}),2,2,'VERSION_CREATED');
    assert.equal(draft.recordId,unknow.recordId);receipt(await action('PURCHASER',pr.p1,unknow.recordId,2,'submit',2),2,3,'SUBMITTED');receipt(await action('ADMIN',pr.p1,unknow.recordId,2,'approve',3),2,4,'APPROVED');
    const future=ok(await get('OWNER',detailPath(pr.p1,unknow.recordId)));assert.equal(future.dateState,'FUTURE');assert.equal(future.reviewState,'APPROVED');
    const leap=receipt(await create('PURCHASER',pr.p1,manufacturerRecord(p,attachments.p1,'SC_LICENSE',p.supplier.s2,p.factory.m1,{issuedOn:'2024-02-01',validFrom:'2024-02-01',endDate:'2024-02-29'})),1,1,'VERSION_CREATED');
    assert.equal(ok(await get('PURCHASER',detailPath(pr.p1,leap.recordId))).endExclusive,'2024-03-01');
    await expect(action('PURCHASER',pr.p1,leap.recordId,1,'submit',1),422);
    await expect(append('PURCHASER',pr.p1,leap.recordId,{expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1,{endDate:'2025-02-29'})}),422);
    await expect(append('PURCHASER',pr.p1,leap.recordId,{expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1,{endDate:'9999-12-31'})}),422);
    await expect(append('PURCHASER',pr.p1,leap.recordId,{expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1,{validFrom:day,endDate:day,endBoundary:'EXCLUSIVE_DATE'})}),422);
    const expired=receipt(await append('PURCHASER',pr.p1,leap.recordId,{expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1,{validFrom:'2020-01-01',endDate:past,endBoundary:'EXCLUSIVE_DATE'})}),2,2,'VERSION_CREATED');
    await expect(action('PURCHASER',pr.p1,expired.recordId,2,'submit',2),422);
    const futureIssued=receipt(await append('PURCHASER',pr.p1,leap.recordId,{expectedRevision:'2',expectedLatestVersion:'2',...doc(attachments.p1,{issuedOn:late,validFrom:late,endDate:later,endBoundary:'EXCLUSIVE_DATE'})}),3,3,'VERSION_CREATED');
    await expect(action('PURCHASER',pr.p1,futureIssued.recordId,3,'submit',3),422);
    await expect(create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-AFTER-ISSUE','2020-01-03')),422);
    // Deterministic server business-day boundary in the isolated process; real sessions/HTTP/DB remain in use.
    // No client date override: separate real fixture authentication clock is held for this test.
    const boundary=receipt(await create('PURCHASER',pr.p1,batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-EXPIRE-AFTER-SUBMIT','2020-01-01',{issuedOn:day,validFrom:day,endDate:late,endBoundary:'EXCLUSIVE_DATE'})),1,1,'VERSION_CREATED');
    receipt(await action('PURCHASER',pr.p1,boundary.recordId,1,'submit',1),1,2,'SUBMITTED');const pre=await counts(db);
    sub.mock.timers.enable({apis:['Date'],now:new Date(late+'T04:00:00Z')});
    try{await expect(action('ADMIN',pr.p1,boundary.recordId,1,'approve',2),422);assert.equal(ok(await get('ADMIN',detailPath(pr.p1,boundary.recordId))).dateState,'EXPIRED');assert.deepEqual(await counts(db),pre);}
    finally{sub.mock.timers.reset();}

  });
  await t.test('[示例] actual current supplier channel, SKU, manufacturer and original maker eligibility all revalidated at review transition',async()=>{
    const c=receipt(await create('BUYER2',pr.p1,batchRecord(p,attachments.b2,'INSPECTION_REPORT',p.supplier.s2,p.factory.m1,p.sku.k1,'EX-RECHECK-LINK'),u(),'MINI'),1,1,'VERSION_CREATED');
    const rid=c.recordId,current=await counts(db);
    const setChannel=status=>db.transaction(tx=>tx.execute(sql`UPDATE supplier_manufacturer SET status=${status},version=version+1 WHERE org_id=${p.org} AND supplier_id=${p.supplier.s2} AND manufacturer_id=${p.factory.m1}`));
    await setChannel('INACTIVE');try{await expect(action('BUYER2',pr.p1,rid,1,'submit',1,undefined,u(),'MINI'),404);assert.deepEqual(await counts(db),current);}finally{await setChannel('ACTIVE');}
    receipt(await action('BUYER2',pr.p1,rid,1,'submit',1,undefined,u(),'MINI'),1,2,'SUBMITTED');const before=await counts(db);
    const setFactory=status=>db.transaction(tx=>tx.execute(sql`UPDATE manufacturer SET status=${status},version=version+1 WHERE org_id=${p.org} AND id=${p.factory.m1}`));
    await setFactory('INACTIVE');try{await expect(action('ADMIN',pr.p1,rid,1,'approve',2),404);}finally{await setFactory('ACTIVE');}
    const setSkuLink=status=>db.transaction(tx=>tx.execute(sql`UPDATE project_sku SET status=${status},version=version+1 WHERE org_id=${p.org} AND project_id=${pr.p1} AND sku_id=${p.sku.k1}`));
    await setSkuLink('INACTIVE');try{await expect(action('ADMIN',pr.p1,rid,1,'approve',2),404);}finally{await setSkuLink('ACTIVE');}
    await roleScope(db,p,'BUYER2',pr.p1,false);try{await expect(action('ADMIN',pr.p1,rid,1,'approve',2),422);assert.deepEqual(await counts(db),before);}finally{await roleScope(db,p,'BUYER2',pr.p1,true);}
    await login('BUYER2','MINI');receipt(await action('ADMIN',pr.p1,rid,1,'approve',2),1,3,'APPROVED');
  });
  await t.test('[示例] hidden latest draft no fallback, only own draft can append, historical decisions remain readable and revocable after parent stop/missing original',async()=>{
    const rid=lic.recordId,foreignDraft=receipt(await append('BUYER2',pr.p1,rid,{expectedRevision:'3',expectedLatestVersion:'1',...doc(attachments.b2)},u(),'MINI',two),2,4,'VERSION_CREATED');assert.equal(foreignDraft.recordId,rid);
    await expect(get('ADMIN',detailPath(pr.p1,rid)),404);await expect(get('PURCHASER',detailPath(pr.p1,rid)),404);
    assert.equal(ok(await get('OWNER',detailPath(pr.p1,rid))).version,'2');assert.equal(ok(await get('BUYER2',detailPath(pr.p1,rid),'MINI')).reviewState,'DRAFT');
    const history=ok(await get('ADMIN',detailPath(pr.p1,rid)+'/versions?limit=1','MINI',two));assert.equal(history.total,'1');assert.equal(history.items[0].version,'1');assert.equal(history.items[0].isLatestVersion,false);assert.equal(history.items[0].revision,'4');
    {const next=ok(await get('ADMIN',detailPath(pr.p1,rid)+'/versions?afterVersion=1'));assert.equal(next.total,'1');assert.deepEqual(next.items,[]);}await expect(get('ADMIN',pathVersion(pr.p1,rid,2)),404);
    await expect(append('PURCHASER',pr.p1,rid,{expectedRevision:'4',expectedLatestVersion:'2',...doc(attachments.p1)}),404);
    await expect(append('PURCHASER',pr.p1,rid,{expectedRevision:'4',expectedLatestVersion:'2',...doc(attachments.p1)},licCreateKey),404);
    await expect(append('PURCHASER',pr.p1,u(),{expectedRevision:'4',expectedLatestVersion:'2',...doc(attachments.p1)},licCreateKey),404);
    await expect(action('ADMIN',pr.p1,rid,2,'approve',4),404);
    const d=ok(await get('BUYER2',pathVersion(pr.p1,rid,2),'MINI'));assert.equal(d.revision,'4');
    const third=receipt(await append('BUYER2',pr.p1,rid,{expectedRevision:d.revision,expectedLatestVersion:'2',...doc(attachments.b2)},u(),'MINI'),3,5,'VERSION_CREATED');assert.equal(third.recordId,rid);
    receipt(await action('BUYER2',pr.p1,rid,3,'submit',5,undefined,u(),'MINI'),3,6,'SUBMITTED');
    await expect(append('PURCHASER',pr.p1,rid,{expectedRevision:'6',expectedLatestVersion:'3',...doc(attachments.p1)}),409);
    await expect(action('ADMIN',pr.p1,rid,3,'reject',6,'DOCUMENT_WITHDRAWN'),400);
    submittedForReject=rid;
    const original=await attachmentRow(db,attachments.p1),file=join(store.fixtureRootForTests(),original.object_key),data=await readFile(file);
    const newer=await attachmentRow(db,attachments.b2),file2=join(store.fixtureRootForTests(),newer.object_key),data2=await readFile(file2);
    await changeProject(db,p,pr.p1,'INACTIVE');await unlink(file);await unlink(file2);
    try{
      assert.equal(ok(await get('OWNER',pathVersion(pr.p1,rid,1))).reviewState,'APPROVED');
      await expect(get('ADMIN',pathVersion(pr.p1,rid,1)+'/download'),503);
      await expect(action('ADMIN',pr.p1,rid,3,'approve',6),404);
      await expect(action('ADMIN',pr.p1,rid,1,'revoke',6,'WRONG_SCOPE'),400);
      const revKey=u();receipt(await action('ADMIN',pr.p1,rid,1,'revoke',6,'INTEGRITY_CONCERN',revKey),1,7,'REVOKED');
      assert.equal(receipt(await action('ADMIN',pr.p1,rid,1,'revoke',6,'INTEGRITY_CONCERN',revKey,'MINI',two),1,7,'REVOKED').replayed,true);
      await expect(action('ADMIN',pr.p1,rid,1,'revoke',7,'INTEGRITY_CONCERN'),409);
      receipt(await action('ADMIN',pr.p1,rid,3,'reject',7,'ATTACHMENT_UNREADABLE'),3,8,'REJECTED');
      const old=ok(await get('OWNER',pathVersion(pr.p1,rid,1)));assert.equal(old.reviewState,'REVOKED');assert.equal(old.isLatestVersion,false);
      const latest=ok(await get('ADMIN',detailPath(pr.p1,rid)));assert.equal(latest.reviewState,'REJECTED');assert.equal(latest.decisionReason,'ATTACHMENT_UNREADABLE');
    }finally{await writeFile(file,data,{flag:'wx',mode:0o600});await writeFile(file2,data2,{flag:'wx',mode:0o600});await changeProject(db,p,pr.p1,'ACTIVE');}
    const newVersion=receipt(await append('PURCHASER',pr.p1,rid,{expectedRevision:'8',expectedLatestVersion:'3',...doc(attachments.p1)}),4,9,'VERSION_CREATED');assert.equal(newVersion.recordId,rid);
    await expect(get('ADMIN',detailPath(pr.p1,rid)),404);
  });
  await t.test('[示例] same-key one actual create, independent app CAS one append/submit success, replay only original receipt',async()=>{
    const c=manufacturerRecord(p,attachments.p1,'BUSINESS_LICENSE',p.supplier.s1,p.factory.m2),k=u(),start=await counts(db);
    const both=await Promise.all([create('PURCHASER',pr.p1,c,k,'WEB',one),create('PURCHASER',pr.p1,c,k,'MINI',two)]),a=both.map(r=>receipt(r,1,1,'VERSION_CREATED'));assert.equal(a[0].recordId,a[1].recordId);assert.deepEqual(a.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(delta(await counts(db),start),[1n,1n,1n,1n,0n]);
    const rid=a[0].recordId,oneAppend={expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1)},otherAppend={expectedRevision:'1',expectedLatestVersion:'1',...doc(attachments.p1)},pre=await counts(db);
    const appendKeys=[u(),u()];
    const cas=await Promise.all([append('PURCHASER',pr.p1,rid,oneAppend,appendKeys[0],'WEB',one),append('PURCHASER',pr.p1,rid,otherAppend,appendKeys[1],'MINI',two)]);assert.deepEqual(cas.map(r=>r.status).sort(),[200,409]);assert.deepEqual(delta(await counts(db),pre),[0n,1n,1n,1n,0n]);
    const winner=cas[0].status===200?0:1;
    const next=ok(await get('PURCHASER',detailPath(pr.p1,rid)));assert.equal(next.version,'2');assert.equal(next.revision,'2');
    const sub=await Promise.all([action('PURCHASER',pr.p1,rid,2,'submit',2,undefined,u(),'WEB',one),action('PURCHASER',pr.p1,rid,2,'submit',2,undefined,u(),'MINI',two)]);
    assert.deepEqual(sub.map(r=>r.status).sort(),[200,409]);
    const rk=u(),review=await Promise.all([action('ADMIN',pr.p1,rid,2,'approve',3,undefined,rk,'WEB',one),action('ADMIN',pr.p1,rid,2,'approve',3,undefined,rk,'MINI',two)]);
    assert.deepEqual(review.map(r=>receipt(r,2,4,'APPROVED').replayed).sort(),[false,true]);
    receipt(await append('BUYER2',pr.p1,rid,{expectedRevision:'4',expectedLatestVersion:'2',...doc(attachments.b2)},u(),'MINI'),3,5,'VERSION_CREATED');
    const oldReceipt=receipt(await append('PURCHASER',pr.p1,rid,winner===0?oneAppend:otherAppend,appendKeys[winner],'MINI',two),2,2,'VERSION_CREATED');
    assert.equal(oldReceipt.replayed,true);await expect(get('PURCHASER',detailPath(pr.p1,rid)),404);
  });
  await t.test('[示例] R2 CREATE fixed identity respects private latest draft across Web/Mini, exact historical receipt only, no weakening of real project production-date conflict or uniqueness',async()=>{
    await login('BUYER2','WEB');
    const body=batchRecord(p,attachments.b2,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-PRIVATE-CREATE'),key=u();
    const original=receipt(await create('BUYER2',pr.p1,body,key,'MINI',two),1,1,'VERSION_CREATED'),rid=original.recordId;
    const stable=await counts(db),candidate={...body,attachmentId:attachments.p1},withoutId=value=>Object.fromEntries(Object.entries(value).filter(([k])=>k!=='requestId'));
    const absent=withoutId((await expect(create('PURCHASER',pr.p1,{...candidate,batchNo:'EX-ABSENT-CREATE',attachmentId:u()}),404)).data);
    for(const [ch,ep] of [['WEB',one],['MINI',two]]){
      await expect(get('PURCHASER',detailPath(pr.p1,rid),ch,ep),404);
      for(const payload of [candidate,{...candidate,productionDate:'2019-12-31'},{...candidate,attachmentId:u()},{...candidate,attachmentId:attachments.b2}]){
        for(const idem of [u(),licCreateKey])assert.deepEqual(withoutId((await expect(create('PURCHASER',pr.p1,payload,idem,ch,ep),404)).data),absent);
      }
      // Other fixed identity forms carry the same privacy boundary despite NULL manufacturer/SKU/batch slots.
      await expect(create('BUYER2',pr.p1,supplierRecord(p,attachments.b2),u(),ch,ep),404);
      await expect(create('BUYER2',pr.p1,manufacturerRecord(p,attachments.b2),u(),ch,ep),404);
      // Existing same-project different identity/date constraints are still hard failures.
      await expect(create('PURCHASER',pr.p1,{...candidate,supplierId:p.supplier.s2,type:'CONFORMITY_CERTIFICATE',productionDate:'2019-12-31'},u(),ch,ep),422);
      // The actual current draft maker still gets the usual genuine duplicate-ID response.
      await expect(create('BUYER2',pr.p1,body,u(),ch,ep),409);
    }
    // The owner-read exception is not a right to replace another maker's draft.
    await db.transaction(tx=>tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.people.DUAL},'OWNER')`));
    try{
      await login('DUAL','MINI');
      assert.equal(ok(await get('DUAL',detailPath(pr.p1,rid),'MINI',two)).makerId,p.people.BUYER2);
      await expect(create('DUAL',pr.p1,{...body,attachmentId:attachments.dual},u(),'MINI',two),404);
    }finally{
      await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${p.org} AND user_id=${p.people.DUAL} AND role_code='OWNER'`));
      await login('DUAL','MINI');
    }
    assert.deepEqual(await counts(db),stable);
    // Once the draft is actually submitted, the normal visible duplicate and conflicting date rules remain unchanged.
    receipt(await action('BUYER2',pr.p1,rid,1,'submit',1,undefined,u(),'WEB'),1,2,'SUBMITTED');
    await expect(create('PURCHASER',pr.p1,candidate,u(),'MINI',two),409);
    await expect(create('PURCHASER',pr.p1,{...candidate,productionDate:'2019-12-31'},u(),'WEB'),422);
    receipt(await action('ADMIN',pr.p1,rid,1,'approve',2),1,3,'APPROVED');
    receipt(await append('PURCHASER',pr.p1,rid,{expectedRevision:'3',expectedLatestVersion:'1',...doc(attachments.p1)},u(),'WEB'),2,4,'VERSION_CREATED');
    const afterAppend=await counts(db);
    for(const [ch,ep] of [['WEB',one],['MINI',two]]){
      await expect(get('BUYER2',detailPath(pr.p1,rid),ch,ep),404);
      const old=receipt(await create('BUYER2',pr.p1,body,key,ch,ep),1,1,'VERSION_CREATED');
      assert.equal(old.recordId,rid);assert.equal(old.replayed,true);
      await expect(create('BUYER2',pr.p1,{...body,documentNo:'[示例] different receipt body'},key,ch,ep),404);
    }
    assert.deepEqual(await counts(db),afterAppend);
    // Different actual makers, same unique fixed identity, two real app/database handles: only one commit.
    const raceBody=batchRecord(p,attachments.p1,'INSPECTION_REPORT',p.supplier.s1,p.factory.m1,p.sku.k1,'EX-PRIVATE-CREATE-RACE');
    const race=await Promise.all([create('PURCHASER',pr.p1,raceBody,u(),'WEB',one),
      create('BUYER2',pr.p1,{...raceBody,attachmentId:attachments.b2,productionDate:'2019-12-31'},u(),'MINI',two)]);
    assert.deepEqual(race.map(r=>r.status).sort(),[200,404]);
    assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM evidence_record WHERE org_id=${p.org} AND project_id=${pr.p1} AND batch_no='EX-PRIVATE-CREATE-RACE'`))[0].n),1n);
    assert.deepEqual(delta(await counts(db),afterAppend),[1n,1n,1n,1n,0n]);
  });
  await t.test('[示例] real file corruption/replay, post-read loss of actual scope, atomic audit/command failures, no bytes on audit fault',async()=>{
    const original=await attachmentRow(db,attachments.p1),file=join(store.fixtureRootForTests(),original.object_key),data=await readFile(file),corrupt=Buffer.from(data);corrupt[10]^=1;
    const rid=submittedForReject,latest=ok(await get('PURCHASER',detailPath(pr.p1,rid)));assert.equal(latest.reviewState,'DRAFT');
    const badBefore=await counts(db);
    await writeFile(file,corrupt);
    try{
      await expect(action('PURCHASER',pr.p1,rid,latest.version,'submit',latest.revision),503);
      await expect(create('PURCHASER',pr.p1,licBody,licCreateKey,'MINI',two),503);
      await expect(action('PURCHASER',pr.p1,lic.recordId,1,'submit',1,undefined,licSubmitKey,'MINI',two),503);
      await expect(get('OWNER',pathVersion(pr.p1,rid,latest.version)+'/download'),503);
      await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.p1,p.supplier.s3)),503);
      assert.deepEqual(await counts(db),badBefore);
    }finally{await writeFile(file,data);}
    let gate=pauseRead(store),pending=action('PURCHASER',pr.p1,rid,latest.version,'submit',latest.revision,undefined,u(),'MINI',two);
    try{await gate.seen;await roleScope(db,p,'PURCHASER',pr.p1,false);gate.resume();await expect(pending,401);}finally{gate.restore();}
    assert.deepEqual(await counts(db),badBefore);await roleScope(db,p,'PURCHASER',pr.p1,true);await login('PURCHASER','MINI');await login('PURCHASER','WEB');
    receipt(await action('PURCHASER',pr.p1,rid,4,'submit',9,undefined,u(),'MINI'),4,10,'SUBMITTED');
    const preReview=await counts(db);gate=pauseRead(store);pending=action('ADMIN',pr.p1,rid,4,'approve',10,undefined,u(),'MINI',two);
    try{await gate.seen;await roleScope(db,p,'ADMIN',pr.p1,false);gate.resume();await expect(pending,401);}finally{gate.restore();}
    assert.deepEqual(await counts(db),preReview);await roleScope(db,p,'ADMIN',pr.p1,true);await login('ADMIN','MINI');await login('ADMIN','WEB');
    const k=u();await triggerFailure(db,'command',true);
    try{await expect(action('ADMIN',pr.p1,rid,4,'approve',10,undefined,k,'MINI'),500);}finally{await triggerFailure(db,'command',false);}
    assert.deepEqual(await counts(db),preReview);receipt(await action('ADMIN',pr.p1,rid,4,'approve',10,undefined,k,'MINI'),4,11,'APPROVED');
    const preAudit=await counts(db);
    await triggerFailure(db,'download',true);
    try{const denied=await expect(get('ADMIN',pathVersion(pr.p1,rid,4)+'/download','MINI'),500);assert(!Buffer.isBuffer(denied.data));}finally{await triggerFailure(db,'download',false);}
    assert.deepEqual(await counts(db),preAudit);
    await unlink(file);
    try{await expect(action('ADMIN',pr.p1,rid,4,'approve',10,undefined,k,'MINI'),503);assert.deepEqual(await counts(db),preAudit);}
    finally{await writeFile(file,data,{flag:'wx',mode:0o600});}
    await bytesCheck(await get('ADMIN',pathVersion(pr.p1,rid,4)+'/download','MINI'),rid);
    const beforeRollback=await counts(db);await triggerFailure(db,'command',true);
    try{await expect(create('PURCHASER',pr.p1,supplierRecord(p,attachments.p1,p.supplier.s3),u(),'MINI'),500);}finally{await triggerFailure(db,'command',false);}
    assert.deepEqual(await counts(db),beforeRollback);
    const events=await db.read(sql`SELECT * FROM evidence_event`),commands=await db.read(sql`SELECT * FROM evidence_command`),downloads=await db.read(sql`SELECT * FROM evidence_download_audit`);
    for(const row of [...events,...commands,...downloads])assert(!('document_no'in row)&&!('issuer'in row)&&!('applicable_scope'in row)&&!('object_key'in row)&&!('token'in row));
  });
  await t.test('[示例] direct database rejects orphan/illegal identity, exact uploader FK, self-review and sequence violations, append-only histories including conflict replacement',async()=>{
    const rid=lic.recordId,current=ok(await get('OWNER',detailPath(pr.p1,rid))),revision=BigInt(current.revision),version=BigInt(current.version)+1n;
    const base=await counts(db);
    const directRecord=(id,supplier,kind,type,manufacturer,sku,batch,production)=>sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version)
      VALUES(${id},${p.org},${pr.p1},${supplier},${kind},${type},${manufacturer},${sku},${batch},${production},1)`;
    await assert.rejects(db.transaction(tx=>tx.execute(directRecord(u(),p.supplier.s3,'SUPPLIER_SUBJECT','SC_LICENSE',null,null,null,null))));
    await assert.rejects(db.transaction(tx=>tx.execute(directRecord(u(),p.supplier.s3,'SUPPLIER_SUBJECT','BUSINESS_LICENSE',p.factory.m1,null,null,null))));
    await assert.rejects(db.transaction(tx=>tx.execute(directRecord(u(),p.supplier.s4,'SUPPLIER_SUBJECT','BUSINESS_LICENSE',null,null,null,null))));
    await assert.rejects(db.transaction(tx=>tx.execute(directRecord(u(),p.supplier.s2,'PRODUCTION_BATCH','CONFORMITY_CERTIFICATE',p.factory.m1,p.sku.k1,'EX-BATCH-A','2019-12-31'))),/production date conflict/i);
    // Eligible scope, but record cannot commit without the exact first version.
    await assert.rejects(db.transaction(tx=>tx.execute(directRecord(u(),p.supplier.s3,'SUPPLIER_SUBJECT','BUSINESS_LICENSE',null,null,null,null))));
    const insertVersion=(record,v,rev,producer,attachment)=>sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope)
      VALUES(${p.org},${pr.p1},${record},${v},${producer},${attachment},${rev},'[示例] DIRECT','[示例] issuer','2020-01-01','2020-01-01','2099-12-31','EXCLUSIVE_DATE','2099-12-31','[示例] scope')`;
    const event=(record,v,rev,actor,op,before,after,reason=null)=>sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms)
      VALUES(${p.org},${pr.p1},${record},${v},${rev},${actor},${u()},${op},${before},${after},${reason},${BigInt(Date.now())})`;
    await assert.rejects(db.transaction(tx=>tx.execute(insertVersion(rid,version,revision+1n,p.people.PURCHASER,attachments.p1))));
    await assert.rejects(db.transaction(async tx=>{
      await tx.execute(insertVersion(rid,version,revision+1n,p.people.PURCHASER,attachments.b2));await tx.execute(event(rid,version,revision+1n,p.people.PURCHASER,'VERSION_CREATED','NONE','DRAFT'));
    }));
    await assert.rejects(db.transaction(async tx=>{
      await tx.execute(insertVersion(rid,version+1n,revision+1n,p.people.PURCHASER,attachments.p1));await tx.execute(event(rid,version+1n,revision+1n,p.people.PURCHASER,'VERSION_CREATED','NONE','DRAFT'));
    }));
    await assert.rejects(db.transaction(tx=>tx.execute(event(rid,BigInt(current.version),revision+2n,p.people.ADMIN,'REVOKED','APPROVED','REVOKED','INVALIDATED'))));
    await assert.rejects(db.transaction(tx=>tx.execute(event(rid,BigInt(current.version),revision+1n,p.people.ADMIN,'APPROVED','SUBMITTED','APPROVED'))));
    for(const q of [
      sql`UPDATE evidence_record SET initial_version=2 WHERE id=${rid}`,sql`DELETE FROM evidence_record WHERE id=${rid}`,
      sql`UPDATE evidence_version SET document_no='[示例] changed' WHERE record_id=${rid}`,sql`DELETE FROM evidence_version WHERE record_id=${rid}`,
      sql`UPDATE evidence_event SET request_id=${u()} WHERE record_id=${rid} AND revision=1`,sql`DELETE FROM evidence_event WHERE record_id=${rid}`,
      sql`UPDATE evidence_command SET request_hash=${'0'.repeat(64)} WHERE record_id=${rid}`,sql`DELETE FROM evidence_command WHERE record_id=${rid}`,
      sql`UPDATE evidence_download_audit SET result='VERIFIED' WHERE record_id=${rid}`,sql`DELETE FROM evidence_download_audit WHERE record_id=${rid}`,
    ])await assert.rejects(db.transaction(tx=>tx.execute(q)));
    if(db.dialect==='sqlite'){
      for(const q of [
        sql`INSERT OR REPLACE INTO evidence_record SELECT * FROM evidence_record WHERE id=${rid}`,
        sql`INSERT OR REPLACE INTO evidence_version SELECT * FROM evidence_version WHERE record_id=${rid} AND version=1`,
        sql`INSERT OR REPLACE INTO evidence_event SELECT * FROM evidence_event WHERE record_id=${rid} AND revision=1`,
        sql`INSERT OR REPLACE INTO evidence_command SELECT * FROM evidence_command WHERE record_id=${rid} AND revision=1`,
        sql`INSERT OR REPLACE INTO evidence_download_audit SELECT * FROM evidence_download_audit WHERE record_id=${rid} LIMIT 1`
      ])await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(q);}));
    }else{
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO evidence_record SELECT * FROM evidence_record WHERE id=${rid} ON CONFLICT(id) DO UPDATE SET initial_version=excluded.initial_version`)));
    }
    assert.deepEqual(await counts(db),base);
    const own=receipt(await append('DUAL',pr.p1,dual.recordId,{expectedRevision:'3',expectedLatestVersion:'1',...doc(attachments.dual)},u(),'MINI'),2,4,'VERSION_CREATED');
    receipt(await action('DUAL',pr.p1,own.recordId,2,'submit',4,undefined,u(),'MINI'),2,5,'SUBMITTED');
    await assert.rejects(db.transaction(tx=>tx.execute(event(own.recordId,2n,6n,p.people.DUAL,'APPROVED','SUBMITTED','APPROVED'))));
    await assert.rejects(db.transaction(tx=>tx.execute(event(own.recordId,2n,6n,p.people.OWNER,'APPROVED','SUBMITTED','APPROVED'))));
    receipt(await action('ADMIN',pr.p1,own.recordId,2,'approve',5),2,6,'APPROVED');
    const unknown=receipt(await create('PURCHASER',pr.p1,supplierRecord(p,attachments.p1,p.supplier.s3,{issuedOn:null,validFrom:null,endDate:null,endBoundary:null})),1,1,'VERSION_CREATED');
    await assert.rejects(db.transaction(tx=>tx.execute(event(unknown.recordId,1n,2n,p.people.PURCHASER,'SUBMITTED','DRAFT','SUBMITTED'))));
    assert.equal(ok(await get('OWNER',detailPath(pr.p1,unknown.recordId))).reviewState,'DRAFT');
    await expect(create('MIXED',pr.p1,manufacturerRecord(p,attachments.p1,'SC_LICENSE',p.supplier.s1,p.factory.m2),u(),'MINI'),404);
    await expect(post('PURCHASER',root(pr.p1),{...supplierRecord(p,attachments.p1,p.supplier.s3),orgId:p.org}),400);
    await expect(post('PURCHASER',root(pr.p1),supplierRecord(p,attachments.p1,p.supplier.s3),u(),'WEB',one,{'x-csrf-token':randomBytes(32).toString('base64url')}),403);
    await expect(post('PURCHASER',root(pr.p1),supplierRecord(p,attachments.p1,p.supplier.s3),u(),'MINI',one,{cookie:web.PURCHASER.cookie}),401);
  });
  await t.test('[示例] 009 exact manifest includes actual version-to-original bindings; missing/wrong schema/checksum/binding reject, independent matching root recovery and bound reads',async()=>{
    await one.app.close();one=null;await two.app.close();two=null;
    const manifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest.schema.length,29);assert.equal(manifest.schema[28].name,'20261230002900_delivery_picking_internal_trips');assert.equal(manifest.schema[27].name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(manifest.schema[26].name,'20261230002700_core_inventory_count');assert.equal(manifest.schema[25].name,'20261230002600_core_quarantine_recheck');assert.equal(manifest.schema[24].name,'20261230002500_smart_text_intake');assert.equal(manifest.schema[23].name,'20261230002400_delivery_price_and_order_draft');assert.equal(manifest.schema[22].name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(manifest.schema[21].name,'20261230002200_core_cash_registration_allocation');assert.equal(manifest.schema[20].name,'20261230002100_core_signed_return_and_red_correction');assert.equal(manifest.schema[19].name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(manifest.schema[18].name,'20261230001900_core_delivery_signature_receivable');assert.equal(manifest.schema[16].name,'20261230001700_core_stock_reservation');assert.equal(manifest.schema[17].name,'20261230001800_core_stock_dispatch_transit');assert.equal(manifest.schema[15].name,'20261230001600_core_manual_sales_order');assert.equal(manifest.format,'XPH_EVIDENCE_V4');assert.deepEqual(manifest.titleProofBindings,[]);assert.equal(manifest.bindings.length,Number((await counts(db))[1]));assert(manifest.bindings.length>6);
    assert(manifest.bindings.every(b=>manifest.objects.some(a=>a.id===b.attachmentId&&a.orgId===b.orgId&&a.projectId===b.projectId&&a.uploaderId===b.makerId)));
    const sourceCheck=await reconcileEvidenceFixture(db,store,CONFIRM);assert.deepEqual(sourceCheck.missingIds,[]);assert.deepEqual(sourceCheck.corruptIds,[]);
    target=await createFixture();await seed(target.db,p);await cloneAttachmentRefs(target,manifest);
    const targetDir=target.evidenceStore.fixtureRootForTests();
    // DB references actually differ: all raw objects exist as metadata but no registered versions.
    await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM));assert.deepEqual(await readdir(targetDir),[]);
    await cloneRegisterRefs(fixture,target);
    for(const wrong of [{...manifest,bindings:manifest.bindings.slice(1)},{...manifest,bindings:manifest.bindings.map((v,i)=>i?v:{...v,attachmentId:u()})},{...manifest,schema:manifest.schema.map((m,i)=>i?m:{...m,checksum:'0'.repeat(64)})}]){
      await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,wrong,CONFIRM));assert.deepEqual(await readdir(targetDir),[]);
    }
    const okRestore=await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest,CONFIRM);assert.deepEqual(okRestore,{missingIds:[],corruptIds:[],orphanKeys:[]});
    assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest);
    await credentials(target.db,p,['OWNER','ADMIN','BUYER2']);
    const restored=await endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);
    try{
      await expect(http(restored,'GET',pathVersion(pr.p1,lic.recordId,4)+'/download',hToken(mini.OWNER,'MINI',restored,false)),401);
      const admin=await signIn(restored,p,'ADMIN','MINI'),owner=await signIn(restored,p,'OWNER','MINI'),other=await signIn(restored,p,'BUYER2','MINI');
      for(const token of [admin,owner])await bytesCheck(await http(restored,'GET',pathVersion(pr.p1,lic.recordId,4)+'/download',hToken(token,'MINI',restored,false)),lic.recordId);
      await expect(http(restored,'GET',pathVersion(pr.p1,lic.recordId,4)+'/download',hToken(other,'MINI',restored,false)),404);
    }finally{await restored.app.close();}
    const first=manifest.objects[0],file=join(targetDir,first.objectKey);await unlink(file);
    assert((await reconcileEvidenceFixture(target.db,target.evidenceStore,CONFIRM)).missingIds.includes(first.id));await assert.rejects(buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM));
    // Actual isolated migration-history checksum alteration, not a source migration edit.
    const actual=(await target.db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`))[0];
    await target.db.transaction(tx=>tx.execute(sql`UPDATE _prisma_migrations SET checksum=${'0'.repeat(64)} WHERE migration_name=${actual.migration_name}`));
    try{await assert.rejects(reconcileEvidenceFixture(target.db,target.evidenceStore,CONFIRM));}
    finally{await target.db.transaction(tx=>tx.execute(sql`UPDATE _prisma_migrations SET checksum=${actual.checksum} WHERE migration_name=${actual.migration_name}`));}
    assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),manifest);assert.deepEqual(await reconcileEvidenceFixture(db,store,CONFIRM),sourceCheck);
    assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`))[0].n),0n);
    assert.equal(fieldBigInt((await db.read(sql`SELECT COUNT(*) AS n FROM journal_line`))[0].n),0n);
  });
}
const oldTables=[
  sql`SELECT * FROM organization ORDER BY id`,sql`SELECT * FROM project ORDER BY id`,sql`SELECT * FROM project_profile ORDER BY org_id,project_id`,
  sql`SELECT * FROM customer ORDER BY id`,sql`SELECT * FROM project_customer ORDER BY org_id,project_id,customer_id`,sql`SELECT * FROM master_audit_event ORDER BY id`,sql`SELECT * FROM master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM sku ORDER BY id`,sql`SELECT * FROM sku_unit ORDER BY id`,sql`SELECT * FROM sku_unit_version ORDER BY org_id,sku_id,unit_id,version`,sql`SELECT * FROM project_sku ORDER BY org_id,project_id,sku_id`,sql`SELECT * FROM sku_master_audit_event ORDER BY id`,sql`SELECT * FROM sku_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM supplier ORDER BY id`,sql`SELECT * FROM manufacturer ORDER BY id`,sql`SELECT * FROM project_supplier ORDER BY org_id,project_id,supplier_id`,sql`SELECT * FROM supplier_manufacturer ORDER BY org_id,supplier_id,manufacturer_id`,sql`SELECT * FROM party_master_audit_event ORDER BY id`,sql`SELECT * FROM party_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM warehouse ORDER BY id`,sql`SELECT * FROM warehouse_profile ORDER BY org_id,warehouse_id`,sql`SELECT * FROM project_warehouse ORDER BY org_id,project_id,warehouse_id`,sql`SELECT * FROM warehouse_master_audit_event ORDER BY id`,sql`SELECT * FROM warehouse_master_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM user_role ORDER BY org_id,user_id,role_code`,sql`SELECT * FROM project_member ORDER BY org_id,user_id,role_code,project_id`,sql`SELECT * FROM warehouse_member ORDER BY org_id,user_id,role_code,warehouse_id`,
  sql`SELECT * FROM posting_event ORDER BY id`,sql`SELECT * FROM journal_event ORDER BY posting_id`,sql`SELECT * FROM journal_line ORDER BY id`,sql`SELECT * FROM idempotency ORDER BY posting_id`,sql`SELECT * FROM outbox ORDER BY posting_id`,sql`SELECT * FROM doc_header ORDER BY id`,sql`SELECT * FROM doc_line ORDER BY id`,
  sql`SELECT * FROM attachment ORDER BY id`,sql`SELECT * FROM attachment_audit_event ORDER BY id`,sql`SELECT * FROM attachment_command ORDER BY org_id,actor_id,operation,idem_key`
];
async function seedOldHistory(db,p){
  const org=p.org,project=p.projects.p1,header=u(),line=u();
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
      VALUES(${header},${org},${project},'TEST',${'EX_HIST_'+u()},'APPROVED',1,${p.people.PURCHASER},${p.people.OWNER})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${line},${org},${project},${header},1)`);
  });
  await recordFoundationPosting(db,{orgId:org,projectId:project,sourceLineId:line,actorId:p.people.FINANCE,eventKind:'FOUNDATION_TEST',occurrence:u(),expectedVersion:1,idempotencyKey:u(),businessDay:'2026-12-30',lines:[{accountCode:'EX_D',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'EX_C',debitCents:'0',creditCents:'9007199254740993'}]});
  await db.transaction(async tx=>{
    const owner=await loadEnabledSubject(tx,org,p.people.OWNER);
    const customer=await executeMasterCommand(tx,owner,'CUSTOMER_CREATE',{},{code:'EX_CERT_CUSTOMER',name:'[示例] old customer',status:'ACTIVE'},u(),u());await executeMasterCommand(tx,owner,'LINK_CREATE',{projectId:project},{customerId:customer.customerId,...act},u(),u());
    await executeSkuCommand(tx,owner,'SKU_PATCH',{skuId:p.sku.k1},{expectedVersion:'1',name:'[示例] old SKU'},u(),u());
    await executePartyCommand(tx,owner,'SUPPLIER_PATCH',{supplierId:p.supplier.s1},{expectedVersion:'1',name:'[示例] old supplier'},u(),u());
    await executeWarehouseCommand(tx,owner,'WAREHOUSE_PATCH',{warehouseId:p.warehouse},{expectedVersion:'1',name:'[示例] old warehouse'},u(),u());
  });
}
export async function runRegisterUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=fixturePlan(),project=p.projects.p1,who=[...ROLE_CODES,'DUAL','MIXED','NOROLE'],versions={},tokens=[];
  let ep,target,copyApp;
  t.after(async()=>{try{if(ep)await ep.app.close();if(copyApp)await copyApp.app.close();if(target)await target.close();}finally{await fixture.close();}});
  const previous=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(previous.length,8);assert.equal(previous[7].migration_name,'20261230000800_core_evidence_attachment');
  await seed(db,p);await seedOldHistory(db,p);await credentials(db,p,who);
  const service=AuthSessions.fixture(db,CONFIRM,randomBytes(32));ep=await endpoint(service,store);
  for(const r of who){
    versions[r]=(await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.people[r]))).authVersion;
    for(const ch of ['WEB','MINI']){const token=await signIn(ep,p,r,ch);tokens.push({r,ch,token});assert.equal(ok(await http(ep,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',hToken(token,ch,ep,false))).userId,p.people[r]);}
  }
  const tok=(r,ch)=>tokens.find(x=>x.r===r&&x.ch===ch).token;
  const priorRaw=await rawUpload(ep,hToken(tok('PURCHASER','WEB'),'WEB',ep,true),project);
  const priorDownload=await http(ep,'GET',rawRoot(project)+'/'+priorRaw.id+'/download',hToken(tok('OWNER','MINI'),'MINI',ep,false));assert.equal(priorDownload.status,200);assert.deepEqual(priorDownload.data,bytes);
  await expect(http(ep,'POST',root(project),{...hToken(tok('PURCHASER','WEB'),'WEB',ep,true),'idempotency-key':u()},supplierRecord(p,priorRaw.id)),404);
  await ep.app.close();ep=null;
  const historySnapshot=()=>Promise.all(oldTables.map(q=>db.read(q))),before=await historySnapshot();assert(before.every(rows=>rows.length>0));
  assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM attachment`))[0].n.toString(),'1');
  const manifest8=await buildEvidenceManifest(db,store,CONFIRM);
  assert.equal(manifest8.format,'XPH_EVIDENCE_V1');assert.equal(manifest8.schema.length,8);assert.deepEqual(Object.keys(manifest8).sort(),['format','schema','waterpoint','objects'].sort());assert.equal(manifest8.objects.length,1);
  target=await createFixture({throughEvidence:true});await seed(target.db,p);await cloneAttachmentRefs(target,manifest8);
  const targetDir=target.evidenceStore.fixtureRootForTests();
  await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,{...manifest8,schema:manifest8.schema.map((m,i)=>i?m:{...m,checksum:'0'.repeat(64)})},CONFIRM));
  assert.deepEqual(await readdir(targetDir),[]);
  assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest8,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
  assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest8);
  assert.deepEqual(await readFile(join(targetDir,manifest8.objects[0].objectKey)),bytes);
  await credentials(target.db,p,['OWNER']);copyApp=await endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);
  const restoredOwner=await signIn(copyApp,p,'OWNER','MINI');assert.deepEqual((await http(copyApp,'GET',rawRoot(project)+'/'+priorRaw.id+'/download',hToken(restoredOwner,'MINI',copyApp,false))).data,bytes);
  await copyApp.app.close();copyApp=null;
  await fixture.migrate();const current=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(current.length,9);assert.equal(current[8].migration_name,'20261230000900_core_evidence_register_review');assert.deepEqual(current.slice(0,8),previous);assert.deepEqual(await historySnapshot(),before);assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n]);
  for(const r of who){
    const affected=['OWNER','PURCHASER','ADMIN','DUAL','MIXED'].includes(r);
    assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.people[r]))).authVersion,versions[r]+(affected?1n:0n));
  }
  const manifest9=await buildEvidenceManifest(db,store,CONFIRM);
  assert.equal(manifest9.format,'XPH_EVIDENCE_V2');assert.equal(manifest9.schema.length,9);assert.deepEqual(manifest9.objects,manifest8.objects);assert.deepEqual(manifest9.bindings,[]);
  await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,manifest9,CONFIRM));
  await assert.rejects(restoreEvidenceFixture(target.db,target.evidenceStore,db,store,manifest8,CONFIRM));assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest8);
  await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),current);assert.deepEqual(await historySnapshot(),before);
  ep=await endpoint(service,store);
  for(const {r,ch,token} of tokens){
    const affected=['OWNER','PURCHASER','ADMIN','DUAL','MIXED'].includes(r);
    const result=await http(ep,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',hToken(token,ch,ep,false));assert.equal(result.status,affected?401:200);
    if(!affected)assert.equal(result.data.userId,p.people[r]);
  }
  let newPurchaser;
  for(const r of ['OWNER','PURCHASER','ADMIN'])for(const ch of ['WEB','MINI']){
    const token=await signIn(ep,p,r,ch),h=hToken(token,ch,ep,false);
    if(r==='OWNER'||r==='PURCHASER'){
      assert.equal(ok(await http(ep,'GET',master(project)+'/skus/'+p.sku.k1+'/units/'+p.unit.case1+'/conversion?qtyE3=2500&expectedUnitVersion=1',h)).baseQtyE3,'30000');
      assert.equal(ok(await http(ep,'GET',master(project)+'/suppliers/'+p.supplier.s1+'/manufacturers/'+p.factory.m1,h)).item.manufacturerId,p.factory.m1);
      assert.equal(ok(await http(ep,'GET',master(project)+'/warehouses/'+p.warehouse,h)).item.warehouseId,p.warehouse);
      const raw=await http(ep,'GET',rawRoot(project)+'/'+priorRaw.id+'/download',h);assert.equal(raw.status,200);assert.deepEqual(raw.data,bytes);
    }else await expect(http(ep,'GET',rawRoot(project)+'/'+priorRaw.id+'/download',h),404);
    if(r==='PURCHASER'&&ch==='MINI')newPurchaser=token;
  }
  const newRaw=await rawUpload(ep,hToken(newPurchaser,'MINI',ep,true),project);assert.notEqual(newRaw.id,priorRaw.id);
  const created=ok(await http(ep,'POST',root(project),{...hToken(newPurchaser,'MINI',ep,true),'idempotency-key':u()},supplierRecord(p,priorRaw.id)));assert.equal(created.version,'1');assert.equal(created.revision,'1');
  await ep.app.close();ep=null;
  const nextManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(nextManifest.bindings.length,1);assert.equal(nextManifest.bindings[0].attachmentId,priorRaw.id);assert.equal(nextManifest.objects.length,2);
  assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),manifest8);
  await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,nextManifest,CONFIRM));
}
