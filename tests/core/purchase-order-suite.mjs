import assert from 'node:assert/strict';
import {randomUUID, randomBytes, createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {createServer} from 'node:net';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {buildApp} from '../../apps/api/dist/app.js';
import {AuthSessions,ACTION_CODES,ROLE_CODES,definition,sql,fieldBigInt,loadEnabledSubject,recordFoundationPosting,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {setFixturePassword} from '../../packages/db/dist/fixture.js';
const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),base=p=>'/api/v1/core/projects/'+p+'/purchase-orders';
const extra=['BUYER2','DUAL','MIXED','ONLY_PROJECT','FOREIGN_OWNER','FOREIGN_BUYER','NOROLE'];
const people=[...ROLE_CODES,...extra];
const ids=ks=>Object.fromEntries(ks.map(k=>[k,u()]));
const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function day(offset=0){return new Date(new Date(formatter.format(new Date())+'T00:00:00Z').valueOf()+offset*86400000).toISOString().slice(0,10);}
const sha=b=>createHash('sha256').update(b).digest('hex');
const roleOf=r=>r==='FOREIGN_OWNER'?['OWNER']:r==='BUYER2'||r==='ONLY_PROJECT'||r==='FOREIGN_BUYER'?['PURCHASER']:r==='DUAL'?['OWNER','PURCHASER']:r==='MIXED'?['PURCHASER','WAREHOUSE']:r==='NOROLE'?[]:[r];
const company=(p,r)=>r.startsWith('FOREIGN')?p.foreign:p.org;
const orgCode=r=>r.startsWith('FOREIGN')?'EX_PO_FOREIGN':'EX_PO_ORG';
const loginName=r=>'ex_po_'+r.toLowerCase();
function plan(){
  return {org:u(),foreign:u(),project:ids(['p1','p2','pool','overhead','unknown','future','foreign']),
    warehouse:ids(['w1','w2','unlinked','foreign']),supplier:ids(['s1','s2','unlinked','foreign']),manufacturer:ids(['m1','m2']),
    sku:ids(['k1','k2','foreign']),unit:ids(['kg1','kg2','case1','third','huge','rational','future','foreign']),
    user:ids(people),password:Object.fromEntries(people.map(r=>[r,randomBytes(24).toString('base64url')])),legacy:u(),legacyEmpty:u(),legacyLine:u()};
}
async function seed(db,p){
  const pr=p.project,w=p.warehouse,s=p.supplier,m=p.manufacturer,k=p.sku,v=p.unit;
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${p.org},'EX_PO_ORG'),(${p.foreign},'EX_PO_FOREIGN')`);
    for(const [label,pid] of Object.entries(pr)){
      const org=label==='foreign'?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${pid},${org},${'EX_'+label.toUpperCase()})`);
      if(label!=='unknown')await tx.execute(sql`INSERT INTO project_profile(org_id,project_id,name,kind,status,valid_from,valid_until_exclusive,version) VALUES
        (${org},${pid},${'[示例] project '+label},${label==='overhead'?'OVERHEAD':label==='pool'?'COMMON_POOL':'BUSINESS'},'ACTIVE',${label==='future'?'9999-01-01':'2000-01-01'},NULL,1)`);
    }
    for(const [label,id] of Object.entries(w)){
      const org=label==='foreign'?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO warehouse(id,org_id,code) VALUES(${id},${org},${'EX_'+label.toUpperCase()})`);
      await tx.execute(sql`INSERT INTO warehouse_profile(org_id,warehouse_id,name,status,valid_from,valid_until_exclusive,version) VALUES(${org},${id},${'[示例] warehouse '+label},'ACTIVE','2000-01-01',NULL,1)`);
    }
    for(const [project,warehouse] of [[pr.p1,w.w1],[pr.p1,w.w2],[pr.p2,w.w1],[pr.pool,w.w1],[pr.future,w.w1],[pr.foreign,w.foreign]]){
      const org=project===pr.foreign?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO project_warehouse(org_id,project_id,warehouse_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${project},${warehouse},'ACTIVE','2000-01-01',NULL,1)`);
    }
    for(const [label,id] of Object.entries(s)){
      const org=label==='foreign'?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO supplier(id,org_id,code,name,status,version) VALUES(${id},${org},${'EX_'+label.toUpperCase()},${'[示例] supplier '+label},'ACTIVE',1)`);
    }
    for(const [label,id] of Object.entries(m))await tx.execute(sql`INSERT INTO manufacturer(id,org_id,code,name,status,version) VALUES(${id},${p.org},${'EX_'+label.toUpperCase()},${'[示例] factory '+label},'ACTIVE',1)`);
    for(const [project,supplier] of [[pr.p1,s.s1],[pr.p1,s.s2],[pr.p2,s.s1],[pr.pool,s.s1],[pr.future,s.s1],[pr.foreign,s.foreign]]){
      const org=project===pr.foreign?p.foreign:p.org;
      await tx.execute(sql`INSERT INTO project_supplier(org_id,project_id,supplier_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${project},${supplier},'ACTIVE','2000-01-01',NULL,1)`);
    }
    await tx.execute(sql`INSERT INTO supplier_manufacturer(org_id,supplier_id,manufacturer_id,status,valid_from,valid_until_exclusive,version) VALUES
      (${p.org},${s.s1},${m.m1},'ACTIVE','2000-01-01',NULL,1),(${p.org},${s.s2},${m.m2},'ACTIVE','2000-01-01',NULL,1)`);
    for(const [sku,unit,label,org] of [[k.k1,v.kg1,'K1',p.org],[k.k2,v.kg2,'K2',p.org],[k.foreign,v.foreign,'K1',p.foreign]]){
      await tx.execute(sql`INSERT INTO sku(id,org_id,code,name,spec,status,version,base_unit_id,base_version) VALUES(${sku},${org},${'EX_'+label},${'[示例] SKU '+label},'','ACTIVE',1,${unit},1)`);
      await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${unit},${org},${sku},'KG','千克','ACTIVE',1,1)`);
      await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${org},${sku},${unit},1,'2000-01-01',1,1)`);
    }
    for(const [unit,code,num,den,from] of [[v.case1,'CASE',12n,1n,'2000-01-01'],[v.third,'THIRD',1n,3n,'2000-01-01'],[v.huge,'HUGE',9223372036854775807n,1n,'2000-01-01'],[v.rational,'RATIONAL',9223372036854775807n,9223372036854775806n,'2000-01-01'],[v.future,'FUTURE',2n,1n,'9999-01-01']]){
      await tx.execute(sql`INSERT INTO sku_unit(id,org_id,sku_id,code,name,status,identity_version,initial_version) VALUES(${unit},${p.org},${k.k1},${code},${'[示例] '+code},'ACTIVE',1,1)`);
      await tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${p.org},${k.k1},${unit},1,${from},${num},${den})`);
    }
    for(const [project,sku] of [[pr.p1,k.k1],[pr.p1,k.k2],[pr.p2,k.k1],[pr.pool,k.k1],[pr.future,k.k1],[pr.foreign,k.foreign]]){
      const org=project===pr.foreign?p.foreign:p.org;await tx.execute(sql`INSERT INTO project_sku(org_id,project_id,sku_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${project},${sku},'ACTIVE','2000-01-01',NULL,1)`);
    }
    for(const r of people){
      const org=company(p,r),id=p.user[r];await tx.execute(sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${id},${org},${loginName(r)},1)`);
      for(const role of roleOf(r)){
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${id},${role})`);
        if(role==='OWNER')continue;
        const projects=r==='FOREIGN_BUYER'?[pr.foreign]:r==='BUYER2'||r==='ONLY_PROJECT'||r==='MIXED'||r==='DUAL'?[pr.p1]:[pr.p1,pr.p2,pr.pool,pr.overhead,pr.unknown,pr.future];
        for(const project of projects)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${id},${role},${project})`);
        const warehouses=r==='FOREIGN_BUYER'?[w.foreign]:r==='ONLY_PROJECT'||(r==='MIXED'&&role==='PURCHASER')?[]:r==='MIXED'?[w.w2]:r==='BUYER2'||r==='DUAL'?[w.w1]:[w.w1,w.w2,w.unlinked];
        for(const wid of warehouses)await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${id},${role},${wid})`);
      }
    }
    // Legacy technical headers remain non-business records; 010 must not claim one.
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES
      (${p.legacy},${p.org},${pr.p1},'PURCHASE_ORDER','EX-LEGACY','DRAFT',1,${p.user.PURCHASER},NULL),
      (${p.legacyEmpty},${p.org},${pr.p1},'PURCHASE_ORDER','EX-EMPTY-LEGACY','DRAFT',1,${p.user.PURCHASER},NULL)`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${p.legacyLine},${p.org},${pr.p1},${p.legacy},1)`);
  });
}
async function credentials(db,p,who=people){for(const r of who)await setFixturePassword(db,CONFIRM,company(p,r),p.user[r],p.password[r]);}
async function endpoint(service,store){
  const temp=createServer();await new Promise((yes,no)=>{temp.once('error',no);temp.listen(0,'127.0.0.1',yes);});const port=temp.address().port;
  await new Promise((yes,no)=>temp.close(e=>e?no(e):yes()));const origin='http://127.0.0.1:'+port;
  const app=buildApp({fixtureAuth:{confirm:CONFIRM,sessions:service,webOrigin:origin},...(store?{fixtureEvidence:store}:{})});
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
function cookie(r){const cookies=r.res.headers.getSetCookie(),session=cookies.find(x=>x.startsWith('__Host-xph_session=')),csrf=cookies.find(x=>x.startsWith('__Host-xph_csrf='));assert(session&&csrf&&session.includes('HttpOnly')&&session.includes('Secure')&&session.includes('SameSite=Strict'));return {cookie:session.split(';')[0]+'; '+csrf.split(';')[0],csrf:csrf.split(';')[0].slice('__Host-xph_csrf='.length)};}
async function login(ep,p,r,ch){const response=await http(ep,'POST','/api/v1/auth/'+ch.toLowerCase()+'/login',ch==='WEB'?{origin:ep.origin}:{},{orgCode:orgCode(r),login:loginName(r),password:p.password[r]});const d=ok(response);return ch==='WEB'?cookie(response):d.accessToken;}
function auth(token,ch,ep,write=false){return ch==='WEB'?{cookie:token.cookie,...(write?{origin:ep.origin,'x-csrf-token':token.csrf}:{})}:{authorization:'Bearer '+token};}
function item(p,extra={}){return {skuId:p.sku.k1,unitId:p.unit.case1,expectedUnitVersion:'1',qtyE3:'2500',purchasePriceE4:'22500',taxRateBps:'1300',expectedManufacturerId:p.manufacturer.m1,...extra};}
function po(p,extra={}){return {supplierId:p.supplier.s1,warehouseId:p.warehouse.w1,plannedDeliveryDate:day(7),lines:[item(p)],...extra};}
function receive(r,version,content,event,status){const d=ok(r);assert.equal(d.headerVersion,String(version));assert.equal(d.contentVersion,String(content));assert.equal(d.event,event);assert.equal(d.status,status);assert.deepEqual(Object.keys(d).sort(),['id','event','status','headerVersion','contentVersion','replayed','requestId'].sort());return d;}
const queries=[sql`SELECT COUNT(*) AS n FROM purchase_order`,sql`SELECT COUNT(*) AS n FROM purchase_order_revision`,sql`SELECT COUNT(*) AS n FROM purchase_order_revision_line`,sql`SELECT COUNT(*) AS n FROM purchase_order_event`,sql`SELECT COUNT(*) AS n FROM purchase_order_command`,sql`SELECT COUNT(*) AS n FROM doc_header`,sql`SELECT COUNT(*) AS n FROM doc_line`];
const balanceQueries=[sql`SELECT COUNT(*) AS n FROM posting_event`,sql`SELECT COUNT(*) AS n FROM journal_event`,sql`SELECT COUNT(*) AS n FROM journal_line`,sql`SELECT COUNT(*) AS n FROM idempotency`,sql`SELECT COUNT(*) AS n FROM outbox`];
async function counts(db,qs=queries){return Promise.all(qs.map(async q=>fieldBigInt((await db.read(q))[0].n)));}
const delta=(after,before)=>after.map((v,i)=>v-before[i]);
async function seedPosting(db,p){
  const header=u(),source=u(),maker=p.user.PURCHASER,approver=p.user.OWNER,actor=p.user.FINANCE;
  await db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${header},${p.org},${p.project.p1},'TEST','EX-OLD-POSTING','APPROVED',1,${maker},${approver})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${source},${p.org},${p.project.p1},${header},1)`);
  });
  return recordFoundationPosting(db,{orgId:p.org,projectId:p.project.p1,sourceLineId:source,expectedVersion:1,actorId:actor,eventKind:'FOUNDATION_TEST',occurrence:u(),idempotencyKey:'EX-'+u(),businessDay:day(),lines:[
    {accountCode:'EX_DEBIT',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'EX_CREDIT',debitCents:'0',creditCents:'9007199254740993'}]});
}
export async function runPurchaseSuite(t,fixture){
  const {db}=fixture,p=plan(),pr=p.project,rate=randomBytes(32),tokens={},clock=Date.now();
  let one,two,mainPo,otherPo,approvedRevision,firstBody,firstKey;
  t.after(async()=>{try{if(one)await one.app.close();if(two)await two.app.close();}finally{await fixture.close();}});
  const token=(r,ch)=>tokens[r+':'+ch],loginRole=async(r,ch)=>{tokens[r+':'+ch]=await login(one,p,r,ch);assert.equal(ok(await http(one,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',auth(token(r,ch),ch,one))).userId,p.user[r]);};
  const get=(r,path,ch='WEB',ep=one)=>http(ep,'GET',path,auth(token(r,ch),ch,ep));
  const post=(r,path,body,key=u(),ch='WEB',ep=one,more={})=>http(ep,'POST',path,{...auth(token(r,ch),ch,ep,true),'idempotency-key':key,...more},body);
  const create=(r,project,body,key=u(),ch='WEB',ep=one)=>post(r,base(project),body,key,ch,ep);
  const action=(r,project,id,op,ver,ch='WEB',key=u(),reason,ep=one)=>post(r,base(project)+'/'+id+'/'+op,{expectedVersion:String(ver),...(reason===undefined?{}:{reason})},key,ch,ep);
  const revise=(r,project,id,body,ch='WEB',key=u(),ep=one)=>post(r,base(project)+'/'+id+'/revisions',body,key,ch,ep);
  const path=id=>base(pr.p1)+'/'+id;
  const noMoney=async()=>assert.deepEqual(await counts(db,balanceQueries),[0n,0n,0n,0n,0n]);
  await t.test('[示例] actual fresh 01000, exact unchanged role catalogue, default closed and real six-role Web/Mini authentication',async()=>{
    const h=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);
    assert.equal(h.length,29);assert.equal(h[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(h[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(h[26].migration_name,'20261230002700_core_inventory_count');assert.equal(h[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(h[24].migration_name,'20261230002500_smart_text_intake');assert.equal(h[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(h[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(h[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(h[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(h[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(h[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(h[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(h[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(h[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(h[14].migration_name,'20261230001500_core_customer_grade');assert.equal(h[13].migration_name,'20261230001400_core_goods_receipt_posting');assert.equal(h[12].migration_name,'20261230001300_core_receipt_disposition');assert.equal(h[11].migration_name,'20261230001200_core_receipt_arrival');assert.equal(h[10].migration_name,'20261230001100_core_feature_configuration');assert.equal(h[8].migration_name,'20261230000900_core_evidence_register_review');assert.equal(h[9].migration_name,'20261230001000_core_purchase_order');
    // R2 explicitly named composite keys retain both real distinct sets of columns.
    if(db.dialect==='postgres'){
      const keys=await db.read(sql`SELECT conname,contype,pg_get_constraintdef(oid) AS definition FROM pg_constraint
         WHERE conrelid='purchase_order_event'::regclass AND conname IN ('po_event_actor_uk','po_event_content_uk') ORDER BY conname`);
      assert.deepEqual(keys.map(x=>[x.conname,x.contype,x.definition]),[
        ['po_event_actor_uk','u','UNIQUE (org_id, project_id, header_id, header_version, actor_id, operation)'],
        ['po_event_content_uk','u','UNIQUE (org_id, project_id, header_id, header_version, content_version, operation)']]);
    }else{
      const ddl=(await db.read(sql`SELECT sql FROM sqlite_master WHERE type='table' AND name='purchase_order_event'`))[0].sql;
      assert.match(ddl,/CONSTRAINT po_event_actor_uk UNIQUE\(org_id,project_id,header_id,header_version,actor_id,operation\)/);
      assert.match(ddl,/CONSTRAINT po_event_content_uk UNIQUE\(org_id,project_id,header_id,header_version,content_version,operation\)/);
    }
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(x=>x.code),[...ACTION_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission`)).map(x=>x.role_code+':'+x.permission_code).sort(),ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
    assert.deepEqual(await counts(db),[0n,0n,0n,0n,0n,0n,0n]);await seed(db,p);await credentials(db,p);
    const plain=buildApp();try{assert.equal((await plain.inject({method:'GET',url:base(pr.p1)})).statusCode,404);}finally{await plain.close();}
    one=await endpoint(AuthSessions.fixture(db,CONFIRM,rate,()=>clock));two=await endpoint(AuthSessions.fixture(fixture.fork(),CONFIRM,rate,()=>clock));
    for(const r of ROLE_CODES)for(const ch of ['WEB','MINI'])await loginRole(r,ch);
    for(const r of extra)await loginRole(r,'MINI');
    for(const r of ['OWNER','FINANCE','PURCHASER'])for(const ch of ['WEB','MINI'])assert.equal(ok(await get(r,base(pr.p1),ch)).total,'0');
    for(const r of ['ADMIN','WAREHOUSE','SALESPERSON'])for(const ch of ['WEB','MINI'])await expect(get(r,base(pr.p1),ch),404);
    for(const r of ['FOREIGN_OWNER','NOROLE','FOREIGN_BUYER'])await expect(get(r,base(pr.p1),'MINI'),404);
    assert.equal(ok(await get('OWNER','/api/v1/core/document-headers/'+p.legacy)).item.id,p.legacy);
    for(const legacy of [p.legacy,p.legacyEmpty])await expect(get('OWNER',path(legacy)),404);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO purchase_order(id,org_id,project_id,doc_type,maker_id,initial_header_version) VALUES(${p.legacyEmpty},${p.org},${pr.p1},'PURCHASE_ORDER',${p.user.PURCHASER},1)`)));
    await noMoney();
  });
  await t.test('[示例] true frozen two-line plan, exact basis/price/tax rounding, typed scopes and idempotency, no posting',async()=>{
    const start=await counts(db);
    firstBody=po(p,{lines:[item(p),item(p,{skuId:p.sku.k2,unitId:p.unit.kg2,qtyE3:'1500',purchasePriceE4:'100',taxRateBps:'10000',expectedManufacturerId:null})]});
    firstKey=u();const r=receive(await create('PURCHASER',pr.p1,firstBody,firstKey),1,1,'CREATED','DRAFT');mainPo=r.id;
    const replay=receive(await create('PURCHASER',pr.p1,firstBody,firstKey,'MINI',two),1,1,'CREATED','DRAFT');assert.equal(replay.id,mainPo);assert.equal(replay.replayed,true);
    assert.deepEqual(delta(await counts(db),start),[1n,1n,2n,1n,1n,1n,2n]);
    assert.equal(ok(await get('OWNER',path(mainPo))).docNo,'PO-'+mainPo);
    const x=ok(await get('FINANCE',path(mainPo),'MINI',two));
    assert.equal(x.headerVersion,'1');assert.equal(x.contentVersion,'1');assert.equal(x.lastEvent,'CREATED');assert.equal(x.lastRejectReason,null);assert.equal(x.approvedBy,null);assert.equal(x.grossCents,'6752');assert.equal(x.netCents,'5974');assert.equal(x.taxCents,'778');
    assert.equal(x.plannedWarehouseId,p.warehouse.w1);assert.equal(x.notReceipt,true);assert.equal(x.notFoodSafetyApproval,true);
    assert.equal(x.lines[0].baseQtyE3,'30000');assert.equal(x.lines[0].unitVersion,'1');assert.equal(x.lines[0].baseUnitVersion,'1');assert.equal(x.lines[0].numerator,'12');assert.equal(x.lines[0].denominator,'1');
    assert.equal(x.lines[0].grossCents,'6750');assert.equal(x.lines[0].netCents,'5973');assert.equal(x.lines[0].taxCents,'777');
    assert.equal(x.lines[1].grossCents,'2');assert.equal(x.lines[1].netCents,'1');assert.equal(x.lines[1].taxCents,'1');assert.equal(x.lines[1].expectedManufacturerId,null);
    assert.equal(x.lines[0].supplierId,undefined);assert.equal(x.lines[0].purchasePriceE4,'22500');
    const generic=ok(await get('OWNER','/api/v1/core/document-headers/'+mainPo)).item;assert(!('grossCents'in generic)&&!('purchasePriceE4'in generic)&&!('lines'in generic));
    const events=await db.read(sql`SELECT * FROM purchase_order_event WHERE header_id=${mainPo}`);
    assert.equal(events.length,1);assert(!('purchase_price_e4'in events[0])&&!('payload'in events[0]));assert.equal(events[0].actor_id,p.user.PURCHASER);
    for(const r of ['ADMIN','WAREHOUSE','SALESPERSON'])for(const ch of ['WEB','MINI'])await expect(get(r,path(mainPo),ch),404);
    await expect(get('FOREIGN_OWNER',path(mainPo),'MINI'),404);await expect(get('OWNER',base(pr.p2)+'/'+mainPo),404);
    await expect(create('OWNER',pr.p1,firstBody),404);await expect(create('FINANCE',pr.p1,firstBody),404);
    await expect(create('PURCHASER',pr.p1,{...firstBody,lines:[item(p)]},firstKey),409);
    await noMoney();
  });
  await t.test('[示例] strict project/warehouse same-role selection, active relationships, held unit versions, input and integer limits',async()=>{
    const before=await counts(db);
    for(const r of ['ONLY_PROJECT','MIXED'])await expect(create(r,pr.p1,po(p,{warehouseId:p.warehouse.w2}),u(),'MINI'),404);
    for(const r of ['ADMIN','WAREHOUSE','SALESPERSON'])await expect(create(r,pr.p1,po(p)),404);
    for(const warehouseId of [p.warehouse.unlinked,p.warehouse.foreign,u()])await expect(create('PURCHASER',pr.p1,po(p,{warehouseId})),404);
    for(const project of [pr.overhead,pr.unknown,pr.future,pr.foreign,u()])await expect(create('PURCHASER',project,po(p)),404);
    await expect(create('PURCHASER',pr.p1,po(p,{supplierId:p.supplier.unlinked})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{supplierId:p.supplier.foreign})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{expectedManufacturerId:p.manufacturer.m2})]})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{skuId:p.sku.foreign,unitId:p.unit.foreign})]})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{unitId:p.unit.kg2})]})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{unitId:p.unit.future})]})),404);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{expectedUnitVersion:'2'})]})),409);
    await expect(create('PURCHASER',pr.p1,po(p,{plannedDeliveryDate:day(-1)})),422);
    await expect(create('PURCHASER',pr.p1,po(p,{plannedDeliveryDate:'2027-02-29'})),422);
    for(const bad of [item(p,{unitId:p.unit.third,qtyE3:'1000'}),item(p,{unitId:p.unit.huge,qtyE3:'2'}),item(p,{qtyE3:'9223372036854775807',unitId:p.unit.case1}),item(p,{qtyE3:'1',unitId:p.unit.kg1,purchasePriceE4:'1'}),item(p,{qtyE3:'9223372036854775807',unitId:p.unit.kg1,purchasePriceE4:'9223372036854775807'}),item(p,{taxRateBps:'10001'})])
      await expect(create('PURCHASER',pr.p1,po(p,{lines:[bad]})),422);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[item(p,{qtyE3:2500})]})),400);
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[]})),400);
    await expect(create('PURCHASER',pr.p1,po(p,{orgId:p.org})),400);
    await expect(post('PURCHASER',base(pr.p1),po(p),u(),'WEB',one,{'x-csrf-token':randomBytes(32).toString('base64url')}),403);
    await expect(post('PURCHASER',base(pr.p1),po(p),u(),'MINI',two,{cookie:token('PURCHASER','WEB').cookie}),401);
    assert.deepEqual(await counts(db),before);
    const large=item(p,{unitId:p.unit.kg1,qtyE3:'9223372036854775807',purchasePriceE4:'100000',taxRateBps:'0',expectedManufacturerId:null});
    await expect(create('PURCHASER',pr.p1,po(p,{lines:[large,large]})),422);
    const exact=receive(await create('PURCHASER',pr.p1,po(p,{lines:[large]})),1,1,'CREATED','DRAFT');
    assert.equal(ok(await get('FINANCE',path(exact.id))).grossCents,'9223372036854775807');
    const rational=receive(await create('PURCHASER',pr.p1,po(p,{lines:[item(p,{unitId:p.unit.rational,qtyE3:'9223372036854775806',purchasePriceE4:'1',taxRateBps:'0',expectedManufacturerId:null})]})),1,1,'CREATED','DRAFT');
    const rationalLine=ok(await get('OWNER',path(rational.id))).lines[0];assert.equal(rationalLine.baseQtyE3,'9223372036854775807');assert.equal(rationalLine.grossCents,'92233720368548');
    const small=item(p,{unitId:p.unit.kg1,qtyE3:'1',purchasePriceE4:'100000',taxRateBps:'0',expectedManufacturerId:null});
    await expect(create('PURCHASER',pr.p1,po(p,{lines:Array.from({length:201},()=>small)})),400);
    const bounded=receive(await create('PURCHASER',pr.p1,po(p,{lines:Array.from({length:200},()=>small)})),1,1,'CREATED','DRAFT');
    const bound=ok(await get('OWNER',path(bounded.id)));assert.equal(bound.grossCents,'200');assert.equal(bound.lines.length,200);assert.equal(bound.lines[199].lineNo,'200');assert.equal(new Set(bound.lines.map(l=>l.lineId)).size,200);
    const pool=receive(await create('PURCHASER',pr.pool,po(p)),1,1,'CREATED','DRAFT');
    assert.equal(ok(await get('OWNER',base(pr.pool)+'/'+pool.id)).projectKind,'COMMON_POOL');
    otherPo=receive(await create('BUYER2',pr.p1,po(p),u(),'MINI'),1,1,'CREATED','DRAFT').id;
    await expect(revise('BUYER2',pr.p1,otherPo,{expectedVersion:'1',...po(p,{warehouseId:p.warehouse.w2})},'MINI'),404);
    await noMoney();
  });
  await t.test('[示例] immutable historic lines, real removed anchor cannot revive, plan revisions with old+new warehouse and distinct maker',async()=>{
    const previous=ok(await get('PURCHASER',path(mainPo))),l1=previous.lines[0].lineId,l2=previous.lines[1].lineId;
    const foreignLine=ok(await get('PURCHASER',path(otherPo))).lines[0].lineId;
    const body={expectedVersion:'1',...po(p,{warehouseId:p.warehouse.w2,lines:[item(p,{lineId:l2,skuId:p.sku.k2,unitId:p.unit.kg2,qtyE3:'3000',expectedManufacturerId:null}),item(p)]})};
    const before=await counts(db);
    await expect(revise('PURCHASER',pr.p1,mainPo,{...body,lines:[item(p,{lineId:foreignLine})]}),404);
    await expect(revise('PURCHASER',pr.p1,mainPo,{...body,lines:[item(p,{lineId:l2}),item(p,{lineId:l2})]}),422);
    await expect(revise('BUYER2',pr.p1,mainPo,body,'MINI'),404);
    await expect(revise('OWNER',pr.p1,mainPo,body),404);
    assert.deepEqual(await counts(db),before);
    const key=u();receive(await revise('PURCHASER',pr.p1,mainPo,body,'MINI',key,two),2,2,'REVISED','DRAFT');
    assert.equal(receive(await revise('PURCHASER',pr.p1,mainPo,body,'WEB',key),2,2,'REVISED','DRAFT').replayed,true);
    const now=ok(await get('OWNER',path(mainPo)));assert.equal(now.plannedWarehouseId,p.warehouse.w2);assert.equal(now.lines[0].lineId,l2);assert.equal(now.lines[0].lineNo,'2');assert.equal(now.lines[0].position,'1');assert.equal(now.lines[1].lineNo,'3');
    assert.equal((await db.read(sql`SELECT COUNT(*) AS n FROM doc_line WHERE header_id=${mainPo}`))[0].n.toString(),'3');
    const old=ok(await get('FINANCE',path(mainPo)+'/revisions/1'));assert.equal(old.isLatestContentVersion,false);assert.equal(old.currentStatus,'DRAFT');assert.equal(old.currentHeaderVersion,'2');assert.equal(old.currentLastEvent,'REVISED');assert.equal(old.currentApprovedBy,null);assert(!('status'in old)&&!('headerVersion'in old)&&!('approvedBy'in old));assert.deepEqual(old.lines,previous.lines);assert.equal(old.plannedWarehouseId,p.warehouse.w1);
    const page=ok(await get('OWNER',path(mainPo)+'/revisions?limit=1'));assert.equal(page.total,'2');assert.equal(page.items[0].contentVersion,'1');
    const page2=ok(await get('OWNER',path(mainPo)+'/revisions?afterVersion=1'));assert.equal(page2.total,'2');assert.equal(page2.items[0].contentVersion,'2');
    await expect(revise('PURCHASER',pr.p1,mainPo,{expectedVersion:'2',...po(p,{lines:[item(p,{lineId:l1})]})}),404);
    await expect(revise('PURCHASER',pr.p1,mainPo,{...body,expectedVersion:'1'}),409);
    await expect(revise('PURCHASER',pr.p1,mainPo,{...body,plannedDeliveryDate:day(8)},'WEB',key),409);
    approvedRevision=body;
    const first=ok(await get('OWNER',base(pr.p1)+'?limit=1')),next=ok(await get('OWNER',base(pr.p1)+'?after='+first.items[0].id));assert.equal(next.total,first.total);assert.equal(Number(first.total),1+next.items.length);
    await expect(get('OWNER',path(mainPo)+'?unknown=1'),400);await expect(get('OWNER',base(pr.p1)+'?limit=201'),400);
    await noMoney();
  });
  await t.test('[示例] independent real owner approval, reject to draft, current parent version/eligibility recheck and historical receipt',async()=>{
    const maker=p.user.PURCHASER,owner=p.user.OWNER;
    const frozen=ok(await get('OWNER',path(mainPo)));
    await db.transaction(tx=>tx.execute(sql`UPDATE supplier SET name='[示例] supplier refreshed',version=version+1 WHERE org_id=${p.org} AND id=${p.supplier.s1}`));
    const before=await counts(db);await expect(action('PURCHASER',pr.p1,mainPo,'submit',2),409);assert.deepEqual(await counts(db),before);
    const revised={...approvedRevision,expectedVersion:'2',lines:frozen.lines.map(l=>item(p,{lineId:l.lineId,skuId:l.skuId,unitId:l.unitId,qtyE3:l.qtyE3,purchasePriceE4:l.purchasePriceE4,taxRateBps:l.taxRateBps,expectedManufacturerId:l.expectedManufacturerId}))};
    receive(await revise('PURCHASER',pr.p1,mainPo,revised),3,3,'REVISED','DRAFT');
    const submitKey=u();receive(await action('PURCHASER',pr.p1,mainPo,'submit',3,'MINI',submitKey),4,3,'SUBMIT','SUBMITTED');
    await expect(action('PURCHASER',pr.p1,mainPo,'approve',4),404);await expect(action('FINANCE',pr.p1,mainPo,'approve',4),404);
    await expect(revise('PURCHASER',pr.p1,mainPo,{...revised,expectedVersion:'4'}),409);
    await db.transaction(tx=>tx.execute(sql`UPDATE manufacturer SET name='[示例] factory refreshed',version=version+1 WHERE org_id=${p.org} AND id=${p.manufacturer.m1}`));
    await expect(action('OWNER',pr.p1,mainPo,'approve',4),409);
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${maker}`));
    try{
      await expect(action('OWNER',pr.p1,mainPo,'approve',4),422);
      await db.transaction(tx=>tx.execute(sql`UPDATE supplier SET status='INACTIVE',version=version+1 WHERE org_id=${p.org} AND id=${p.supplier.s1}`));
      try{receive(await action('OWNER',pr.p1,mainPo,'reject',4,'MINI',u(),'PRICE_OR_TAX'),5,3,'REJECT','DRAFT');}
      finally{await db.transaction(tx=>tx.execute(sql`UPDATE supplier SET status='ACTIVE',version=version+1 WHERE org_id=${p.org} AND id=${p.supplier.s1}`));}
    }finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${maker}`));}
    await loginRole('PURCHASER','WEB');await loginRole('PURCHASER','MINI');
    const latest=ok(await get('OWNER',path(mainPo))),newBody={...revised,expectedVersion:'5'};
    assert.equal(latest.headerVersion,'5');assert.equal(latest.contentVersion,'3');assert.equal(latest.status,'DRAFT');assert.equal(latest.lastEvent,'REJECT');assert.equal(latest.lastRejectReason,'PRICE_OR_TAX');assert.equal(latest.approvedBy,null);
    receive(await revise('PURCHASER',pr.p1,mainPo,newBody),6,4,'REVISED','DRAFT');
    const repaired=ok(await get('OWNER',path(mainPo)));assert.equal(repaired.lastEvent,'REVISED');assert.equal(repaired.lastRejectReason,null);assert.equal(repaired.approvedBy,null);
    receive(await action('PURCHASER',pr.p1,mainPo,'submit',6),7,4,'SUBMIT','SUBMITTED');
    const approveKey=u();receive(await action('OWNER',pr.p1,mainPo,'approve',7,'WEB',approveKey),8,4,'APPROVE','APPROVED');
    assert.equal(receive(await action('OWNER',pr.p1,mainPo,'approve',7,'MINI',approveKey,undefined,two),8,4,'APPROVE','APPROVED').replayed,true);
    assert.equal(receive(await action('PURCHASER',pr.p1,mainPo,'submit',3,'WEB',submitKey),4,3,'SUBMIT','SUBMITTED').replayed,true);
    assert.equal((await db.read(sql`SELECT approver_id FROM doc_header WHERE id=${mainPo}`))[0].approver_id,owner);
    const decision=ok(await get('PURCHASER',path(mainPo)));assert.equal(decision.lastEvent,'APPROVE');assert.equal(decision.approvedBy,owner);assert.equal(decision.lastRejectReason,null);
    const oldDecision=ok(await get('PURCHASER',path(mainPo)+'/revisions/1'));assert.equal(oldDecision.currentLastEvent,'APPROVE');assert.equal(oldDecision.currentApprovedBy,owner);assert.equal(oldDecision.currentStatus,'APPROVED');assert.equal(oldDecision.isLatestContentVersion,false);assert(!('approvedBy'in oldDecision)&&!('status'in oldDecision));
    await expect(revise('PURCHASER',pr.p1,mainPo,{...newBody,expectedVersion:'8'}),409);
    await expect(action('OWNER',pr.p1,mainPo,'reject',8,'WEB',u(),'OTHER_REVIEW'),409);
    const own=receive(await create('DUAL',pr.p1,po(p),u(),'MINI'),1,1,'CREATED','DRAFT');
    receive(await action('DUAL',pr.p1,own.id,'submit',1,'MINI'),2,1,'SUBMIT','SUBMITTED');
    await expect(action('DUAL',pr.p1,own.id,'approve',2,'MINI'),404);
    let immediate=false;await assert.rejects(db.transaction(async tx=>{try{await tx.execute(sql`INSERT INTO purchase_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms)
      VALUES(${p.org},${pr.p1},${own.id},3,1,${p.user.DUAL},'APPROVE','SUBMITTED','APPROVED',NULL,${u()},${BigInt(Date.now())})`);}catch(e){immediate=true;throw e;}}));assert.equal(immediate,true);
    const ownKey=u();receive(await action('OWNER',pr.p1,own.id,'approve',2,'WEB',ownKey),3,1,'APPROVE','APPROVED');
    await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.DUAL}`));
    try{assert.equal(receive(await action('OWNER',pr.p1,own.id,'approve',2,'MINI',ownKey,undefined,two),3,1,'APPROVE','APPROVED').replayed,true);}
    finally{await db.transaction(tx=>tx.execute(sql`UPDATE app_user SET enabled=1 WHERE org_id=${p.org} AND id=${p.user.DUAL}`));}
    await noMoney();
  });
  await t.test('[示例] date rollover, newly effective conversion version, real membership removal and no role splicing',async sub=>{
    const expires=receive(await create('PURCHASER',pr.p1,po(p,{plannedDeliveryDate:day()})),1,1,'CREATED','DRAFT'),tomorrow=day(1);
    receive(await action('PURCHASER',pr.p1,expires.id,'submit',1),2,1,'SUBMIT','SUBMITTED');
    const b=receive(await create('PURCHASER',pr.p1,po(p,{plannedDeliveryDate:day(10)})),1,1,'CREATED','DRAFT');
    await db.transaction(tx=>tx.execute(sql`INSERT INTO sku_unit_version(org_id,sku_id,unit_id,version,effective_from,numerator,denominator) VALUES(${p.org},${p.sku.k1},${p.unit.case1},2,${tomorrow},24,1)`));
    sub.mock.timers.enable({apis:['Date'],now:new Date(tomorrow+'T04:00:00Z')});
    try{
      await expect(action('OWNER',pr.p1,expires.id,'approve',2),422);
      await expect(action('PURCHASER',pr.p1,b.id,'submit',1),409);
      assert.equal(ok(await get('OWNER',path(b.id))).lines[0].baseQtyE3,'30000');
      const revised=receive(await revise('PURCHASER',pr.p1,b.id,{expectedVersion:'1',...po(p,{plannedDeliveryDate:day(10),lines:[item(p,{expectedUnitVersion:'2'})]})}),2,2,'REVISED','DRAFT');
      assert.equal(ok(await get('OWNER',path(revised.id))).lines[0].baseQtyE3,'60000');
      receive(await action('PURCHASER',pr.p1,b.id,'submit',2),3,2,'SUBMIT','SUBMITTED');
      receive(await action('OWNER',pr.p1,b.id,'approve',3),4,2,'APPROVE','APPROVED');
    }finally{sub.mock.timers.reset();}
    await db.transaction(async tx=>{
      await tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND user_id=${p.user.BUYER2} AND role_code='PURCHASER' AND warehouse_id=${p.warehouse.w1}`);
      await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'PURCHASER',${p.warehouse.w2})`);
    });
    await expect(action('BUYER2',pr.p1,otherPo,'submit',1,'MINI'),401);
    await loginRole('BUYER2','MINI');await expect(action('BUYER2',pr.p1,otherPo,'submit',1,'MINI'),404);
    // Explicitly keep role scope and actual parent membership independent.
    assert.equal(ok(await get('BUYER2',path(otherPo),'MINI')).status,'DRAFT');
    await expect(revise('BUYER2',pr.p1,otherPo,{expectedVersion:'1',...po(p,{warehouseId:p.warehouse.w2})},'MINI'),404);
    await db.transaction(async tx=>{
      await tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND user_id=${p.user.BUYER2} AND role_code='PURCHASER' AND warehouse_id=${p.warehouse.w2}`);
      await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.BUYER2},'PURCHASER',${p.warehouse.w1})`);
    });
    await loginRole('BUYER2','MINI');await noMoney();
  });
  await t.test('[示例] true concurrent two handles, lost response idempotency, compare-and-set, failed audit/receipt rollback',async()=>{
    const body=po(p),key=u(),before=await counts(db);
    const result=await Promise.all([create('PURCHASER',pr.p1,body,key,'WEB',one),create('PURCHASER',pr.p1,body,key,'MINI',two)]),a=result.map(r=>receive(r,1,1,'CREATED','DRAFT'));
    assert.equal(a[0].id,a[1].id);assert.deepEqual(a.map(x=>x.replayed).sort(),[false,true]);assert.deepEqual(delta(await counts(db),before),[1n,1n,1n,1n,1n,1n,1n]);
    const rid=a[0].id,current=ok(await get('OWNER',path(rid))),update={expectedVersion:'1',...body,lines:[item(p,{lineId:current.lines[0].lineId,qtyE3:'3000'})]};
    const changes=await Promise.all([revise('PURCHASER',pr.p1,rid,update,'WEB',u(),one),revise('PURCHASER',pr.p1,rid,update,'MINI',u(),two)]);
    assert.deepEqual(changes.map(x=>x.status).sort(),[200,409]);
    const submitted=await Promise.all([action('PURCHASER',pr.p1,rid,'submit',2,'WEB',u(),undefined,one),action('PURCHASER',pr.p1,rid,'submit',2,'MINI',u(),undefined,two)]);
    assert.deepEqual(submitted.map(r=>r.status).sort(),[200,409]);
    const approve=u(),approved=await Promise.all([action('OWNER',pr.p1,rid,'approve',3,'WEB',approve,undefined,one),action('OWNER',pr.p1,rid,'approve',3,'MINI',approve,undefined,two)]);
    assert.deepEqual(approved.map(r=>receive(r,4,2,'APPROVE','APPROVED').replayed).sort(),[false,true]);
    const stable=await counts(db);
    if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`CREATE TRIGGER ex_po_fail BEFORE INSERT ON purchase_order_command BEGIN SELECT RAISE(ABORT,'example failure'); END`));
    else await db.transaction(async tx=>{await tx.execute(sql`CREATE FUNCTION ex_po_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'example failure'; END; $$`);await tx.execute(sql`CREATE TRIGGER ex_po_fail BEFORE INSERT ON purchase_order_command FOR EACH ROW EXECUTE FUNCTION ex_po_fail()`);});
    try{await expect(create('PURCHASER',pr.p1,po(p)),500);assert.deepEqual(await counts(db),stable);}
    finally{
      if(db.dialect==='sqlite')await db.transaction(tx=>tx.execute(sql`DROP TRIGGER ex_po_fail`));
      else await db.transaction(async tx=>{await tx.execute(sql`DROP TRIGGER ex_po_fail ON purchase_order_command`);await tx.execute(sql`DROP FUNCTION ex_po_fail()`);});
    }
    await noMoney();
  });
  await t.test('[示例] directly guarded typed identity/line/approval and append-only histories; no accidental financial posting',async()=>{
    const current=ok(await get('OWNER',path(mainPo))),firstLine=current.lines[0].lineId,before=await counts(db);
    for(const q of [
      sql`UPDATE doc_header SET status='DRAFT',approver_id=NULL,version=version+1 WHERE id=${mainPo}`,
      sql`UPDATE doc_header SET doc_no='EX-REWRITE',version=version+1 WHERE id=${mainPo}`,
      sql`DELETE FROM doc_header WHERE id=${mainPo}`,sql`UPDATE purchase_order SET maker_id=${p.user.OWNER} WHERE id=${mainPo}`,
      sql`DELETE FROM purchase_order WHERE id=${mainPo}`,sql`UPDATE doc_line SET line_no=line_no+1 WHERE id=${firstLine}`,
      sql`DELETE FROM doc_line WHERE id=${firstLine}`,
      sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${u()},${p.org},${pr.p1},${mainPo},200)`,
      sql`UPDATE purchase_order_revision SET gross_cents=gross_cents+1 WHERE header_id=${mainPo}`,
      sql`DELETE FROM purchase_order_revision WHERE header_id=${mainPo}`,
      sql`UPDATE purchase_order_revision_line SET purchase_price_e4=1 WHERE header_id=${mainPo}`,
      sql`DELETE FROM purchase_order_revision_line WHERE header_id=${mainPo}`,
      sql`UPDATE purchase_order_event SET reason='OTHER_REVIEW' WHERE header_id=${mainPo}`,
      sql`DELETE FROM purchase_order_event WHERE header_id=${mainPo}`,sql`DELETE FROM purchase_order_command WHERE header_id=${mainPo}`,
      sql`INSERT INTO purchase_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms) VALUES(${p.org},${pr.p1},${mainPo},9,4,${p.user.PURCHASER},'APPROVE','SUBMITTED','APPROVED',NULL,${u()},${BigInt(Date.now())})`,
      sql`INSERT INTO purchase_order(id,org_id,project_id,doc_type,maker_id,initial_header_version) VALUES(${u()},${p.org},${pr.p1},'PURCHASE_ORDER',${p.user.PURCHASER},1)`,
      sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES(${u()},${p.org},${pr.p1},${otherPo},2)`
    ])await assert.rejects(db.transaction(tx=>tx.execute(q)));
    if(db.dialect==='sqlite'){
      for(const q of [sql`INSERT OR REPLACE INTO doc_header SELECT * FROM doc_header WHERE id=${mainPo}`,sql`INSERT OR REPLACE INTO doc_line SELECT * FROM doc_line WHERE id=${firstLine}`,sql`INSERT OR REPLACE INTO purchase_order_event SELECT * FROM purchase_order_event WHERE header_id=${mainPo} AND header_version=1`,sql`INSERT OR REPLACE INTO purchase_order_revision_line SELECT * FROM purchase_order_revision_line WHERE header_id=${mainPo} AND content_version=4 AND position=1`])
        await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(q);}));
    }else await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO doc_header SELECT * FROM doc_header WHERE id=${mainPo} ON CONFLICT(id) DO UPDATE SET version=excluded.version`)));
    await assert.rejects(recordFoundationPosting(db,{orgId:p.org,projectId:pr.p1,sourceLineId:firstLine,expectedVersion:8,actorId:p.user.FINANCE,eventKind:'FOUNDATION_TEST',occurrence:u(),idempotencyKey:'EX-'+u(),businessDay:day(),lines:[{accountCode:'EX_A',debitCents:'1',creditCents:'0'},{accountCode:'EX_B',debitCents:'0',creditCents:'1'}]}));
    assert.deepEqual(await counts(db),before);await noMoney();
    assert.deepEqual(ok(await get('OWNER',path(mainPo))).lines,current.lines);
    // Prove immediate exact DB checks, not a deferred missing-snapshot failure mistaken for arithmetic validation.
    const fresh=receive(await create('PURCHASER',pr.p1,po(p)),1,1,'CREATED','DRAFT'),stable=await counts(db);
    const copyLine=(baseDelta,grossDelta,netDelta,taxDelta)=>sql`INSERT INTO purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,line_no,position,supplier_id,sku_id,sku_name,sku_version,sku_link_version,
      unit_id,unit_name,unit_identity_version,unit_version,base_unit_id,base_unit_name,base_unit_version,numerator,denominator,expected_manufacturer_id,expected_manufacturer_name,manufacturer_version,manufacturer_channel_version,
      qty_e3,base_qty_e3,purchase_price_e4,tax_rate_bps,gross_cents,net_cents,tax_cents)
      SELECT org_id,project_id,header_id,2,line_id,line_no,position,supplier_id,sku_id,sku_name,sku_version,sku_link_version,
      unit_id,unit_name,unit_identity_version,unit_version,base_unit_id,base_unit_name,base_unit_version,numerator,denominator,expected_manufacturer_id,expected_manufacturer_name,manufacturer_version,manufacturer_channel_version,
      qty_e3,base_qty_e3+${baseDelta},purchase_price_e4,tax_rate_bps,gross_cents+${grossDelta},net_cents+${netDelta},tax_cents+${taxDelta}
      FROM purchase_order_revision_line WHERE header_id=${fresh.id} AND content_version=1`;
    let inserted=false;
    await assert.rejects(db.transaction(async tx=>{await tx.execute(copyLine(0,0,0,0));inserted=true;throw new Error('rollback positive pending line');}));assert.equal(inserted,true);
    for(const q of [copyLine(1,0,0,0),copyLine(0,1,1,0),copyLine(0,0,-1,1)]){
      let immediate=false;await assert.rejects(db.transaction(async tx=>{try{await tx.execute(q);}catch(e){immediate=true;throw e;}}));assert.equal(immediate,true);
    }
    let eventInserted=false;
    await assert.rejects(db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO purchase_order_event(org_id,project_id,header_id,header_version,content_version,actor_id,operation,before_state,after_state,reason,request_id,occurred_ms) VALUES
        (${p.org},${pr.p1},${fresh.id},2,1,${p.user.PURCHASER},'SUBMIT','DRAFT','SUBMITTED',NULL,${u()},${BigInt(Date.now())})`);
      eventInserted=true;
    }));assert.equal(eventInserted,true);assert.deepEqual(await counts(db),stable);assert.equal(ok(await get('OWNER',path(fresh.id))).status,'DRAFT');
    // The old non-business source is still usable by its prior foundation rules.
    await seedPosting(db,p);
    assert.deepEqual(await counts(db,balanceQueries),[1n,1n,2n,1n,1n]);
  });
}

function examplePdf(){
  const chunks=['%PDF-1.4\n% EXAMPLE ONLY\n'],offsets=[];
  for(const [i,val] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>'].entries()){
    offsets.push(Buffer.byteLength(chunks.join('')));chunks.push((i+1)+' 0 obj\n'+val+'\nendobj\n');
  }
  const at=Buffer.byteLength(chunks.join(''));chunks.push('xref\n0 4\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');return Buffer.from(chunks.join(''));
}
const oldQueries=[sql`SELECT * FROM organization ORDER BY id`,sql`SELECT * FROM project ORDER BY id`,sql`SELECT * FROM project_profile ORDER BY org_id,project_id`,
  sql`SELECT * FROM app_user ORDER BY id`,sql`SELECT * FROM role ORDER BY code`,sql`SELECT * FROM permission ORDER BY code`,sql`SELECT * FROM role_permission ORDER BY role_code,permission_code`,
  sql`SELECT * FROM user_role ORDER BY org_id,user_id,role_code`,sql`SELECT * FROM project_member ORDER BY org_id,user_id,role_code,project_id`,sql`SELECT * FROM warehouse_member ORDER BY org_id,user_id,role_code,warehouse_id`,
  sql`SELECT * FROM supplier ORDER BY id`,sql`SELECT * FROM manufacturer ORDER BY id`,sql`SELECT * FROM project_supplier ORDER BY org_id,project_id,supplier_id`,sql`SELECT * FROM supplier_manufacturer ORDER BY org_id,supplier_id,manufacturer_id`,
  sql`SELECT * FROM warehouse ORDER BY id`,sql`SELECT * FROM warehouse_profile ORDER BY org_id,warehouse_id`,sql`SELECT * FROM project_warehouse ORDER BY org_id,project_id,warehouse_id`,
  sql`SELECT * FROM sku ORDER BY id`,sql`SELECT * FROM sku_unit ORDER BY id`,sql`SELECT * FROM sku_unit_version ORDER BY org_id,sku_id,unit_id,version`,sql`SELECT * FROM project_sku ORDER BY org_id,project_id,sku_id`,
  sql`SELECT * FROM attachment ORDER BY id`,sql`SELECT * FROM attachment_audit_event ORDER BY id`,sql`SELECT * FROM attachment_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM evidence_record ORDER BY id`,sql`SELECT * FROM evidence_version ORDER BY org_id,project_id,record_id,version`,sql`SELECT * FROM evidence_event ORDER BY org_id,project_id,record_id,revision`,sql`SELECT * FROM evidence_command ORDER BY org_id,actor_id,operation,idem_key`,
  sql`SELECT * FROM evidence_download_audit ORDER BY id`,sql`SELECT * FROM doc_header ORDER BY id`,sql`SELECT * FROM doc_line ORDER BY id`,
  sql`SELECT * FROM posting_event ORDER BY id`,sql`SELECT * FROM journal_event ORDER BY posting_id`,sql`SELECT * FROM journal_line ORDER BY id`,sql`SELECT * FROM outbox ORDER BY posting_id`,sql`SELECT * FROM idempotency ORDER BY posting_id`];
export async function runPurchaseUpgrade(t,fixture,createFixture){
  const {db,evidenceStore:store}=fixture,p=plan(),pr=p.project,rate=randomBytes(32),tokens={},versions={},clock=Date.now();
  let ep,target9;const pdf=examplePdf(),service=AuthSessions.fixture(db,CONFIRM,rate,()=>clock);
  t.after(async()=>{try{if(ep)await ep.app.close();if(target9)await target9.close();}finally{await fixture.close();}});
  const previous=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);assert.equal(previous.length,9);assert.equal(previous[8].migration_name,'20261230000900_core_evidence_register_review');
  await seed(db,p);await credentials(db,p,ROLE_CODES);await seedPosting(db,p);
  ep=await endpoint(service,store);
  for(const r of ROLE_CODES){
    versions[r]=(await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.user[r]))).authVersion;
    for(const ch of ['WEB','MINI'])tokens[r+':'+ch]=await login(ep,p,r,ch);
  }
  const headers=(r,ch,write=false)=>auth(tokens[r+':'+ch],ch,ep,write),write=(r,ch,path,body)=>http(ep,'POST',path,{...headers(r,ch,true),'idempotency-key':u()},body);
  await expect(write('PURCHASER','WEB',base(pr.p1),po(p)),404);
  const rawRoot='/api/v1/core/projects/'+pr.p1+'/evidence-attachments',recordRoot='/api/v1/core/projects/'+pr.p1+'/evidence-records';
  const raw=ok(await http(ep,'POST',rawRoot,{...headers('PURCHASER','MINI',true),'idempotency-key':u(),'content-type':'application/pdf'},pdf));
  assert.equal(raw.sha256,sha(pdf));const doc=ok(await write('PURCHASER','WEB',recordRoot,{scopeKind:'SUPPLIER_SUBJECT',type:'BUSINESS_LICENSE',supplierId:p.supplier.s1,attachmentId:raw.id,documentNo:'[示例] PO旧证',issuer:'[示例] 签发',issuedOn:'2020-01-01',validFrom:'2020-01-01',endDate:'2099-12-31',endBoundary:'INCLUSIVE_DATE',applicableScope:'[示例] 旧证范围'}));
  const ver=recordRoot+'/'+doc.recordId+'/versions/1';
  assert.equal(ok(await write('PURCHASER','MINI',ver+'/submit',{expectedRevision:'1'})).revision,'2');
  assert.equal(ok(await write('ADMIN','WEB',ver+'/approve',{expectedRevision:'2'})).revision,'3');
  assert.deepEqual((await http(ep,'GET',ver+'/download',headers('ADMIN','MINI'))).data,pdf);
  await ep.app.close();ep=null;
  const snapshot=()=>Promise.all(oldQueries.map(q=>db.read(q))),before=await snapshot();assert(before.every(rows=>rows.length>0));
  const manifest9=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest9.schema.length,9);assert.equal(manifest9.format,'XPH_EVIDENCE_V2');assert.equal(manifest9.bindings.length,1);assert.equal(manifest9.objects.length,1);
  const original=await readFile(join(store.fixtureRootForTests(),manifest9.objects[0].objectKey));assert.deepEqual(original,pdf);
  target9=await createFixture({throughRegister:true});await seed(target9.db,p);
  await target9.db.transaction(async tx=>{
    for(const r of await db.read(sql`SELECT * FROM attachment ORDER BY id`))await tx.execute(sql`INSERT INTO attachment(id,org_id,project_id,uploader_id,object_key,sha256,byte_length,mime,created_ms,status) VALUES(${r.id},${r.org_id},${r.project_id},${r.uploader_id},${r.object_key},${r.sha256},${fieldBigInt(r.byte_length)},${r.mime},${fieldBigInt(r.created_ms)},${r.status})`);
    for(const r of await db.read(sql`SELECT * FROM evidence_record ORDER BY id`))await tx.execute(sql`INSERT INTO evidence_record(id,org_id,project_id,source_supplier_id,scope_kind,type,manufacturer_id,sku_id,batch_no,production_date,initial_version) VALUES(${r.id},${r.org_id},${r.project_id},${r.source_supplier_id},${r.scope_kind},${r.type},${r.manufacturer_id},${r.sku_id},${r.batch_no},${r.production_date},${fieldBigInt(r.initial_version)})`);
    for(const r of await db.read(sql`SELECT * FROM evidence_version ORDER BY version`))await tx.execute(sql`INSERT INTO evidence_version(org_id,project_id,record_id,version,maker_id,attachment_id,created_revision,document_no,issuer,issued_on,valid_from,end_date,end_boundary,end_exclusive,applicable_scope) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${r.maker_id},${r.attachment_id},${fieldBigInt(r.created_revision)},${r.document_no},${r.issuer},${r.issued_on},${r.valid_from},${r.end_date},${r.end_boundary},${r.end_exclusive},${r.applicable_scope})`);
    for(const r of await db.read(sql`SELECT * FROM evidence_event ORDER BY revision`))await tx.execute(sql`INSERT INTO evidence_event(org_id,project_id,record_id,version,revision,actor_id,request_id,operation,before_state,after_state,reason,occurred_ms) VALUES(${r.org_id},${r.project_id},${r.record_id},${fieldBigInt(r.version)},${fieldBigInt(r.revision)},${r.actor_id},${r.request_id},${r.operation},${r.before_state},${r.after_state},${r.reason},${fieldBigInt(r.occurred_ms)})`);
  });
  assert.deepEqual(await readdir(target9.evidenceStore.fixtureRootForTests()),[]);
  assert.deepEqual(await restoreEvidenceFixture(db,store,target9.db,target9.evidenceStore,manifest9,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
  assert.deepEqual(await buildEvidenceManifest(target9.db,target9.evidenceStore,CONFIRM),manifest9);
  await fixture.migrate();const next=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(next.length,10);assert.equal(next[9].migration_name,'20261230001000_core_purchase_order');assert.deepEqual(next.slice(0,9),previous);
  assert.deepEqual(await snapshot(),before);assert.deepEqual((await counts(db)).slice(0,5),[0n,0n,0n,0n,0n]);
  for(const r of ROLE_CODES)assert.equal((await db.transaction(tx=>loadEnabledSubject(tx,p.org,p.user[r]))).authVersion,versions[r]);
  await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),next);assert.deepEqual(await snapshot(),before);
  const manifest10=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(manifest10.schema.length,10);assert.equal(manifest10.format,'XPH_EVIDENCE_V2');assert.deepEqual(manifest10.bindings,manifest9.bindings);assert.deepEqual(manifest10.objects,manifest9.objects);assert.notEqual(manifest10.waterpoint,manifest9.waterpoint);
  await assert.rejects(restoreEvidenceFixture(db,store,target9.db,target9.evidenceStore,manifest10,CONFIRM));
  await assert.rejects(restoreEvidenceFixture(target9.db,target9.evidenceStore,db,store,manifest9,CONFIRM));
  assert.deepEqual(await buildEvidenceManifest(target9.db,target9.evidenceStore,CONFIRM),manifest9);
  assert.deepEqual(await readFile(join(store.fixtureRootForTests(),manifest10.objects[0].objectKey)),original);
  assert.deepEqual(await readFile(join(target9.evidenceStore.fixtureRootForTests(),manifest9.objects[0].objectKey)),original);
  ep=await endpoint(service,store);
  for(const r of ROLE_CODES)for(const ch of ['WEB','MINI'])assert.equal(ok(await http(ep,'GET','/api/v1/auth/'+ch.toLowerCase()+'/me',headers(r,ch))).userId,p.user[r]);
  const approved=ok(await http(ep,'GET',recordRoot+'/'+doc.recordId,headers('ADMIN','WEB')));assert.equal(approved.reviewState,'APPROVED');
  assert.deepEqual((await http(ep,'GET',ver+'/download',headers('ADMIN','MINI'))).data,pdf);
  const created=receive(await write('PURCHASER','MINI',base(pr.p1),po(p)),1,1,'CREATED','DRAFT');
  receive(await write('PURCHASER','WEB',base(pr.p1)+'/'+created.id+'/submit',{expectedVersion:'1'}),2,1,'SUBMIT','SUBMITTED');
  receive(await write('OWNER','MINI',base(pr.p1)+'/'+created.id+'/approve',{expectedVersion:'2'}),3,1,'APPROVE','APPROVED');
  assert.equal(ok(await http(ep,'GET',base(pr.p1)+'/'+created.id,headers('FINANCE','WEB'))).grossCents,'6750');
  assert.deepEqual(await counts(db,balanceQueries),[1n,1n,2n,1n,1n]);
  assert.equal(fieldBigInt((await db.read(sql`SELECT total_cents FROM journal_event`))[0].total_cents),9007199254740993n);
}

// Existing synthetic purchase/attachment fixture helpers reused by the independent 01000→01100 migration test.
export const featureFixtureHelpers=Object.freeze({plan,seed,credentials,endpoint,http,ok,expect,login,auth,po,receive,seedPosting,examplePdf,oldQueries,balanceQueries,base,counts});
