import {afterGradeAction} from './reservation-permissions.mjs';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {AuthSessions,CustomerGrades,ACTION_CODES,ROLE_CODES,definition,sql,fieldBigInt,buildEvidenceManifest,restoreEvidenceFixture} from '../../packages/db/dist/index.js';
import {buildApp} from '../../apps/api/dist/app.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';

const CONFIRM='ISOLATED_TEST_ONLY',u=()=>randomUUID(),BASE='/api/v1/core/master/customer-grades';
const path=(p,c)=>'/api/v1/core/master/projects/'+p+'/customers/'+c;
const master='/api/v1/core/master',n=fieldBigInt;
const raw=q=>({sqlite:q,postgres:q,values:[]});
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const snapshot=async(db,tables)=>Promise.all(tables.map(async t=>(await db.read(raw('SELECT * FROM '+t))).map(stable).sort()));
const NEW=['customer_grade','customer_grade_version','project_customer_grade','project_customer_grade_version','customer_grade_request','customer_grade_decision','customer_grade_event','customer_grade_command'];
const counts=async db=>Promise.all(NEW.map(async name=>n((await db.read(raw('SELECT COUNT(*) AS n FROM '+name)))[0].n)));
const gradeAction=a=>a.startsWith('customer.grade.');
const review=(C,r,route,req,expected,key=u(),ch='MINI')=>C.post(r,route+'/'+req.id+'/approve',{expectedVersion:expected},key,ch);
const deny=(C,r,route,req,expected,key=u())=>C.post(r,route+'/'+req.id+'/reject',{expectedVersion:expected,reason:'STALE_VERSION'},key,'MINI');
const create=(code,extra={})=>({expectedVersion:'0',code,label:'[示例] '+code,status:'ACTIVE',...extra});
const assign=(gradeId,expected='0',gv='1',extra={})=>({expectedVersion:expected,expectedProjectVersion:'1',expectedCustomerVersion:'1',expectedLinkVersion:'1',state:'ASSIGNED',gradeId,expectedGradeVersion:gv,validUntilExclusive:null,...extra});
const unassign=(expected,extra={})=>assign(null,expected,null,{state:'UNASSIGNED',...extra});
async function seedCustomers(db,p){
 const c=u(),foreign=u(),other=u(),unlinked=u();
 await db.transaction(async tx=>{
  for(const [cid,org,code] of [[c,p.org,'EX_C'],[other,p.org,'EX_OTHER'],[unlinked,p.org,'EX_UNLINKED'],[foreign,p.foreign,'EX_C']])
   await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${cid},${org},${code},'[示例] 真实隔离客户','ACTIVE',1)`);
  for(const [cid,org,pid,end] of [[c,p.org,p.project.p1,null],[c,p.org,p.project.p2,null],[other,p.org,p.project.p1,D.day(10)],[foreign,p.foreign,p.project.foreign,null]])
   await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${org},${pid},${cid},'ACTIVE','2000-01-01',${end},1)`);
 });
 return {c,foreign,other,unlinked};
}
async function addMixed(db,p){
 await db.transaction(async tx=>{
  await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.MIXED},'SALESPERSON')`);
  await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.MIXED},'SALESPERSON',${p.project.p2})`);
 });
}
const exactMeta=x=>{assert(!Object.hasOwn(x,'priceE4'));assert(!Object.hasOwn(x,'amountCents'));assert(!Object.hasOwn(x,'makerId'));assert(!Object.hasOwn(x,'reviewerId'));assert(!Object.hasOwn(x,'token'));assert(!Object.hasOwn(x,'gradeRequestId'));assert(!Object.hasOwn(x,'approvalRequestId'));};
export async function runGradeSuite(t,fixture){
 const {db,evidenceStore:store}=fixture,p=H.plan(),frozen=Date.now(),svc=AuthSessions.fixture(db,CONFIRM,randomBytes(32),()=>frozen),tokens={};
 let ep,C,ids,route,route2,gradeId,req1,assigned1,assignKey,approveKey,reverse,staleReq,approvedMs,otherGrade,foreignGrade,oldMaker;
 t.after(async()=>{try{if(ep)await ep.app.close();}finally{await fixture.close();}});
 await t.test('[示例] 015 fresh exact history, no grade defaults, six actions and six real roles Web/Mini',async()=>{
  const history=await db.read(sql`SELECT migration_name FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(history.length,29);assert.equal(history[28].migration_name,'20261230002900_delivery_picking_internal_trips');assert.equal(history[27].migration_name,'20261230002800_intake_source_and_confirmed_drafts');assert.equal(history[26].migration_name,'20261230002700_core_inventory_count');assert.equal(history[25].migration_name,'20261230002600_core_quarantine_recheck');assert.equal(history[24].migration_name,'20261230002500_smart_text_intake');assert.equal(history[23].migration_name,'20261230002400_delivery_price_and_order_draft');assert.equal(history[22].migration_name,'20261230002300_core_invoice_matching_project_ledger');assert.equal(history[21].migration_name,'20261230002200_core_cash_registration_allocation');assert.equal(history[20].migration_name,'20261230002100_core_signed_return_and_red_correction');assert.equal(history[19].migration_name,'20261230002000_core_delivery_reject_return_quarantine');assert.equal(history[18].migration_name,'20261230001900_core_delivery_signature_receivable');assert.equal(history[16].migration_name,'20261230001700_core_stock_reservation');assert.equal(history[17].migration_name,'20261230001800_core_stock_dispatch_transit');assert.equal(history[15].migration_name,'20261230001600_core_manual_sales_order');assert.equal(history[14].migration_name,'20261230001500_core_customer_grade');assert.equal(history[13].migration_name,'20261230001400_core_goods_receipt_posting');
  assert.deepEqual(await counts(db),Array(8).fill(0n));
  assert.deepEqual(ACTION_CODES.filter(gradeAction).sort(),['customer.grade.assignment.read','customer.grade.assignment.request','customer.grade.assignment.review','customer.grade.catalog.read','customer.grade.catalog.request','customer.grade.catalog.review']);
  assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
  assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code),ACTION_CODES.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
  await H.seed(db,p);await addMixed(db,p);ids=await seedCustomers(db,p);
  await db.transaction(tx=>tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.foreign},${p.user.FOREIGN_BUYER},'OWNER')`));
  await H.credentials(db,p,[...ROLE_CODES,'DUAL','MIXED','FOREIGN_OWNER','FOREIGN_BUYER','NOROLE']);
  await H.seedPosting(db,p);
  ep=await H.endpoint(svc,store);C=D.clients(ep,tokens);await D.login(ep,p,tokens,[...ROLE_CODES,'DUAL','MIXED','FOREIGN_OWNER','FOREIGN_BUYER','NOROLE']);
  route=path(p.project.p1,ids.c);route2=path(p.project.p2,ids.c);
  const def=buildApp();try{assert.equal((await def.inject({method:'GET',url:BASE})).statusCode,404);}finally{await def.close();}
  assert.equal(H.ok(await C.get('OWNER',BASE)).total,'0');assert.equal(H.ok(await C.get('OWNER',route+'/grade')).state,'NONE');
  assert.equal(H.ok(await C.get('OWNER',route+'/grade-versions')).frontier.currentVersion,'0');
  await H.expect(C.get('OWNER','/api/v1/delivery/prices/quote'),404);
  const currentPrices=H.ok(await C.get('OWNER','/api/v1/core/features/delivery.prices'));
  assert.equal(currentPrices.registryStatus,'IMPLEMENTED');assert.equal(currentPrices.state,'DISABLED');
  assert.equal(currentPrices.configVersion,'0');assert.equal(currentPrices.canEnable,true);assert.equal(currentPrices.explicitConfiguration,false);
 });
 await t.test('[示例] dictionary pending creates no actual grade; independent current Owner approval, replay no second event',async()=>{
  const key=u(),b=create('EX_A');req1=H.ok(await C.post('OWNER',BASE+'/requests',b,key));
  assert.equal(req1.event,'REQUESTED');assert.equal(req1.resultVersion,null);gradeId=req1.gradeId;
  const pending=H.ok(await C.get('OWNER',BASE+'/requests/'+req1.id));assert.equal(pending.status,'PENDING_REVIEW');assert.equal(pending.state,'ACTIVE');assert.equal(pending.gradeRequestId,req1.id);assert.notEqual(pending.requestId,req1.id);const listedRequest=H.ok(await C.get('OWNER',BASE+'/requests')).items.find(x=>x.id===req1.id);assert.equal(listedRequest.gradeRequestId,pending.gradeRequestId);assert(!Object.hasOwn(listedRequest,'requestId'));
  assert.equal(H.ok(await C.get('OWNER',BASE)).total,'0');await H.expect(C.get('OWNER',BASE+'/'+gradeId),404);
  const before=await counts(db);const replay=H.ok(await C.post('OWNER',BASE+'/requests',b,key,'MINI'));assert.equal(replay.id,req1.id);assert.equal(replay.replayed,true);assert.deepEqual(await counts(db),before);
  await H.expect(C.post('OWNER',BASE+'/requests',create('EX_DIFFERENT'),key),409);
  await H.expect(review(C,'OWNER',BASE+'/requests',req1,'0'),404);
  await H.expect(review(C,'FINANCE',BASE+'/requests',req1,'0'),404);
  approveKey=u();const ok=H.ok(await review(C,'DUAL',BASE+'/requests',req1,'0',approveKey));assert.equal(ok.resultVersion,'1');
  const gradeDetail=H.ok(await C.get('OWNER',BASE+'/'+gradeId));assert.equal(gradeDetail.label,b.label);assert.equal(gradeDetail.approvalRequestId,req1.id);assert.notEqual(gradeDetail.requestId,req1.id);const gradeListed=H.ok(await C.get('OWNER',BASE)).items.find(x=>x.id===gradeId);assert.equal(gradeListed.approvalRequestId,gradeDetail.approvalRequestId);assert(!Object.hasOwn(gradeListed,'requestId'));
  assert.equal(H.ok(await review(C,'DUAL',BASE+'/requests',req1,'0',approveKey,'WEB')).replayed,true);
  const gradeVersion=H.ok(await C.get('OWNER',BASE+'/'+gradeId+'/versions/1'));assert.equal(gradeVersion.version,'1');assert.equal(gradeVersion.approvalRequestId,req1.id);assert.notEqual(gradeVersion.requestId,req1.id);assert.equal(H.ok(await C.get('OWNER',BASE+'/'+gradeId+'/versions')).items[0].approvalRequestId,req1.id);
  await H.expect(C.post('OWNER',BASE+'/'+gradeId+'/requests',{expectedVersion:'1',label:b.label,status:'ACTIVE'}),422);
  await H.expect(C.post('OWNER',BASE+'/requests',create('EX_A')),409);
  for(const bad of [create('x',{label:' x'}),create('X',{label:'X\u007f'}),create('X',{status:'INACTIVE'}),create('X',{expectedVersion:'1'})])await H.expect(C.post('OWNER',BASE+'/requests',bad),422);
  await H.expect(C.post('OWNER',BASE+'/requests',{...create('EX_FUTURE'),validFrom:D.day(1)}),400);
 });
 await t.test('[示例] ASCII format guards reject non-text or incomplete NUL values before publication; valid typed and nullable source facts remain',async()=>{
  const before=await snapshot(db,NEW),ledger=await D.ledger(db);
  const tail=String.fromCharCode(0)+'[EXAMPLE]',goodHash='a'.repeat(64);
  const now=BigInt(Date.now()),date=D.day();
  if(db.dialect==='sqlite'){
   const rows=await db.read(sql`SELECT name,sql AS definition FROM sqlite_master WHERE type='table' AND name IN ('customer_grade_request','customer_grade_decision','customer_grade','customer_grade_version','project_customer_grade','project_customer_grade_version','customer_grade_event','customer_grade_command')`);
   const covered=rows.flatMap(row=>row.definition.split('\n').filter(line=>/^ \w+ TEXT (?:NOT NULL )?CHECK\(/.test(line)&&!line.startsWith(' label ')));
   assert.equal(covered.length,58);
   for(const line of covered){const col=line.trim().split(' ')[0];assert(line.includes("typeof("+col+")='text'")&&line.includes("instr("+col+",char(0))=0"));}
   const probe=(await db.read(sql`SELECT instr(${'EX'+tail},char(0)) AS at,typeof(CAST('EX' AS BLOB)) AS storage`))[0];assert.equal(n(probe.at),3n);assert.equal(probe.storage,'blob');
  }
  const validReq=H.ok(await C.get('OWNER',BASE+'/requests/'+req1.id));assert.equal(validReq.gradeRequestId,req1.id);
  const valid=(await db.read(sql`SELECT project_id,customer_id,valid_until_exclusive,code FROM customer_grade_request WHERE id=${req1.id}`))[0];
  assert.deepEqual({...valid},{project_id:null,customer_id:null,valid_until_exclusive:null,code:'EX_A'});
  const rejectFormat=error=>db.dialect==='postgres'||/CHECK constraint failed/i.test(String(error?.message));
  async function badRequest(field,blob=false){
   const rid=u(),gid=u(),eid=u(),baseCode='EX_FORMAT_'+u();
   const valueId=field==='id'?rid+tail:rid,valueGrade=field==='grade_id'?gid+tail:gid,valueCode=field==='code'&&!blob?baseCode+tail:baseCode,
    valueDay=field==='created_day'?date+tail:date,valueEvent=field==='event_id'?eid+tail:eid;
   let accepted=false;
   await assert.rejects(db.transaction(async tx=>{
    if(blob)await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,code,label,state,grade_id,expected_version,maker_id,created_ms,created_day,event_id,event_operation)
    VALUES(${rid},${p.org},'CATALOG',CAST(${baseCode} AS BLOB),'[示例] guard','ACTIVE',${gid},0,${p.user.OWNER},${now},${date},${eid},'REQUESTED')`);
    else await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,code,label,state,grade_id,expected_version,maker_id,created_ms,created_day,event_id,event_operation)
    VALUES(${valueId},${p.org},'CATALOG',${valueCode},'[示例] guard','ACTIVE',${valueGrade},0,${p.user.OWNER},${now},${valueDay},${valueEvent},'REQUESTED')`);
    accepted=true;
   }),rejectFormat);
   assert.equal(accepted,false);
  }
  for(const field of ['id','grade_id','code','created_day','event_id'])await badRequest(field);
  if(db.dialect==='sqlite')await badRequest('code',true);
  // The genuine approved grade and valid parent allow this request shape;
  // only the new ASCII-date complete-value check must refuse it.
  let accepted=false;
  await assert.rejects(db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,state,grade_id,project_id,customer_id,expected_version,expected_project_version,expected_customer_version,expected_link_version,expected_grade_version,valid_until_exclusive,maker_id,created_ms,created_day,event_id,event_operation)
    VALUES(${u()},${p.org},'ASSIGNMENT','ASSIGNED',${gradeId},${p.project.p1},${ids.c},0,1,1,1,1,${D.day(1)+tail},${p.user.OWNER},${now},${date},${u()},'REQUESTED')`);accepted=true;
  }),rejectFormat);assert.equal(accepted,false);
  async function badCommand(field,blob=false){
   const rid=u(),gid=u(),eid=u(),idem='EX_'+u(),cc='EX_FORMAT_'+u();
   let staged=0;
   await assert.rejects(db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,code,label,state,grade_id,expected_version,maker_id,created_ms,created_day,event_id,event_operation)
     VALUES(${rid},${p.org},'CATALOG',${cc},'[示例] transaction guard','ACTIVE',${gid},0,${p.user.OWNER},${now},${date},${eid},'REQUESTED')`);staged++;
    await tx.execute(sql`INSERT INTO customer_grade_event(id,org_id,request_id,kind,actor_id,operation,expected_version,grade_id,state,occurred_ms,occurred_day)
     VALUES(${eid},${p.org},${rid},'CATALOG',${p.user.OWNER},'REQUESTED',0,${gid},'ACTIVE',${now},${date})`);staged++;
    if(blob)await tx.execute(sql`INSERT INTO customer_grade_command(org_id,actor_id,request_id,operation,idem_key,request_hash,event_id)
     VALUES(${p.org},${p.user.OWNER},${rid},'REQUESTED',${idem},CAST(${goodHash} AS BLOB),${eid})`);
    else await tx.execute(sql`INSERT INTO customer_grade_command(org_id,actor_id,request_id,operation,idem_key,request_hash,event_id)
     VALUES(${p.org},${p.user.OWNER},${rid},'REQUESTED',${field==='idem_key'?idem+tail:idem},${field==='request_hash'?goodHash+tail:goodHash},${eid})`);
    staged++;
   }),rejectFormat);
   assert.equal(staged,2,'request and event were real inserts, the format failure aborted before command and rolled both back');
  }
  await badCommand('idem_key');await badCommand('request_hash');if(db.dialect==='sqlite')await badCommand('request_hash',true);
  assert.deepEqual(await snapshot(db,NEW),before);assert.deepEqual(await D.ledger(db),ledger);
 });
 await t.test('[示例] exact company/project scope, true same-role intersections and no management history for ordinary actors',async()=>{
  for(const r of ['OWNER','FINANCE','SALESPERSON'])for(const ch of ['WEB','MINI']){
   const none=H.ok(await C.get(r,route+'/grade',ch));assert.equal(none.state,'NONE');assert.equal(none.assignmentVersion,'0');exactMeta(none);
  }
  for(const r of ['ADMIN','PURCHASER','WAREHOUSE','NOROLE','FOREIGN_OWNER','MIXED'])await H.expect(C.get(r,route+'/grade'),404);
  assert.equal(H.ok(await C.get('MIXED',route2+'/grade')).state,'NONE');
  for(const r of ['FINANCE','SALESPERSON','ADMIN','PURCHASER','WAREHOUSE','MIXED']){
   await H.expect(C.get(r,BASE),404);await H.expect(C.get(r,route+'/grade-versions'),404);await H.expect(C.get(r,route+'/grade-requests'),404);
  }
  for(const [r,pid,cid] of [['OWNER',p.project.foreign,ids.foreign],['OWNER',p.project.p1,ids.foreign],['FOREIGN_OWNER',p.project.p1,ids.c],['OWNER',p.project.pool,ids.c],['OWNER',p.project.overhead,ids.c],['OWNER',p.project.p1,ids.unlinked]])await H.expect(C.get(r,path(pid,cid)+'/grade'),404);
  assert.equal(H.ok(await C.get('FOREIGN_OWNER',path(p.project.foreign,ids.foreign)+'/grade')).state,'NONE');
  await H.expect(C.get('FOREIGN_OWNER',BASE+'/'+gradeId),404);
 });
 await t.test('[示例] exact prior 004 relation/parents, independent assignment approval; pending is NONE, valid has exact safe versions',async()=>{
  const b=assign(gradeId);assignKey=u();assigned1=H.ok(await C.post('OWNER',route+'/grade-requests',b,assignKey));
  assert.equal(H.ok(await C.get('FINANCE',route+'/grade')).state,'NONE');
  await H.expect(C.post('OWNER',route2+'/grade-requests',b,assignKey),409);
  await H.expect(review(C,'OWNER',route+'/grade-requests',assigned1,'0'),404);
  await H.expect(review(C,'DUAL',route2+'/grade-requests',assigned1,'0'),404);
  const ok=H.ok(await review(C,'DUAL',route+'/grade-requests',assigned1,'0'));assert.equal(ok.resultVersion,'1');
  const out=H.ok(await C.get('SALESPERSON',route+'/grade','MINI'));assert.equal(out.state,'VALID');
  assert.equal(out.gradeId,gradeId);assert.equal(out.gradeVersion,'1');assert.equal(out.assignmentVersion,'1');assert.equal(out.linkVersion,'1');exactMeta(out);
  assert.equal(H.ok(await C.get('OWNER',route2+'/grade')).state,'NONE');
  const hist=H.ok(await C.get('OWNER',route+'/grade-versions/1'));assert.equal(hist.item.gradeVersion,'1');assert.equal(hist.frontier.projectVersion,'1');assert.equal(hist.item.approvalRequestId,assigned1.id);assert(!Object.hasOwn(hist.item,'requestId'));assert.notEqual(hist.requestId,assigned1.id);assert.equal(H.ok(await C.get('OWNER',route+'/grade-versions')).items[0].approvalRequestId,assigned1.id);const ar=H.ok(await C.get('OWNER',route+'/grade-requests/'+assigned1.id));assert.equal(ar.gradeRequestId,assigned1.id);assert.notEqual(ar.requestId,assigned1.id);assert.equal(H.ok(await C.get('OWNER',route+'/grade-requests')).items[0].gradeRequestId,assigned1.id);
  for(const ch of ['WEB','MINI']){
   // H.http already proves top-level trace matches actual x-request-id; the
   // grade business references must agree with immutable request/decision rows.
   const details=H.ok(await C.get('OWNER',BASE+'/'+gradeId,ch)),listed=H.ok(await C.get('OWNER',BASE,ch)).items.find(x=>x.id===gradeId);
   assert.equal(details.approvalRequestId,req1.id);assert.equal(listed.approvalRequestId,req1.id);assert.notEqual(details.requestId,req1.id);assert(!Object.hasOwn(listed,'requestId'));
   const vd=H.ok(await C.get('OWNER',BASE+'/'+gradeId+'/versions/1',ch)),vl=H.ok(await C.get('OWNER',BASE+'/'+gradeId+'/versions',ch)).items[0];assert.equal(vd.approvalRequestId,vl.approvalRequestId);assert.equal(vd.approvalRequestId,req1.id);assert.notEqual(vd.requestId,req1.id);
   const rd=H.ok(await C.get('OWNER',BASE+'/requests/'+req1.id,ch)),rl=H.ok(await C.get('OWNER',BASE+'/requests',ch)).items.find(x=>x.id===req1.id);assert.equal(rd.gradeRequestId,rl.gradeRequestId);assert.equal(rd.gradeRequestId,req1.id);assert.notEqual(rd.requestId,req1.id);
   const av=H.ok(await C.get('OWNER',route+'/grade-versions/1',ch)),al=H.ok(await C.get('OWNER',route+'/grade-versions',ch)).items[0];assert.equal(av.item.approvalRequestId,al.approvalRequestId);assert.equal(av.item.approvalRequestId,assigned1.id);assert.notEqual(av.requestId,assigned1.id);assert(!Object.hasOwn(av.item,'requestId'));
   const ad=H.ok(await C.get('OWNER',route+'/grade-requests/'+assigned1.id,ch)),ar=H.ok(await C.get('OWNER',route+'/grade-requests',ch)).items.find(x=>x.id===assigned1.id);assert.equal(ad.gradeRequestId,ar.gradeRequestId);assert.equal(ad.gradeRequestId,assigned1.id);assert.notEqual(ad.requestId,assigned1.id);
   for(const actor of ['FINANCE','SALESPERSON'])exactMeta(H.ok(await C.get(actor,route+'/grade',ch)));
  }
  const actualRefs=await db.read(sql`SELECT request_id,decision_id FROM customer_grade_version WHERE grade_id=${gradeId} AND version=1`);assert.equal(actualRefs[0].request_id,req1.id);assert.equal(actualRefs[0].decision_id,H.ok(await C.get('OWNER',BASE+'/'+gradeId)).decisionId);
  const actualAssignment=await db.read(sql`SELECT request_id,decision_id FROM project_customer_grade_version WHERE org_id=${p.org} AND project_id=${p.project.p1} AND customer_id=${ids.c} AND version=1`);assert.equal(actualAssignment[0].request_id,assigned1.id);assert.equal(actualAssignment[0].decision_id,H.ok(await C.get('OWNER',route+'/grade-versions/1')).item.decisionId);
  await H.expect(C.post('OWNER',route+'/grade-requests',assign(gradeId,'1')),422);
  await H.expect(C.post('OWNER',route+'/grade-requests',assign(gradeId,'1','1',{expectedLinkVersion:'2'})),409);
  await H.expect(C.post('OWNER',path(p.project.p1,ids.other)+'/grade-requests',assign(gradeId)),422);
  await H.expect(C.post('OWNER',path(p.project.p1,ids.other)+'/grade-requests',assign(gradeId,'0','1',{validUntilExclusive:D.day(11)})),422);
 });
 await t.test('[示例] same company may share code only across companies; same-code distinct pending approvals one winner, stale independent reject',async()=>{
  const q=H.ok(await C.post('OWNER',BASE+'/requests',create('EX_OTHER'))),q2=H.ok(await C.post('OWNER',BASE+'/requests',create('EX_OTHER')));
  const foreign=H.ok(await C.post('FOREIGN_OWNER',BASE+'/requests',create('EX_A')));
  await H.expect(review(C,'DUAL',BASE+'/requests',foreign,'0'),404);
  assert.equal(H.ok(await review(C,'FOREIGN_BUYER',BASE+'/requests',foreign,'0')).resultVersion,'1');
  assert.equal(H.ok(await C.get('FOREIGN_OWNER',BASE+'/'+foreign.gradeId)).code,'EX_A');
  const results=await Promise.all([review(C,'DUAL',BASE+'/requests',q,'0'),review(C,'DUAL',BASE+'/requests',q2,'0')]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const winner=results[0].status===200?q:q2,loser=winner===q?q2:q;otherGrade=winner.gradeId;
  assert.equal(H.ok(await deny(C,'DUAL',BASE+'/requests',loser,'0')).status,'REJECTED');
  assert.equal(H.ok(await C.get('OWNER',BASE+'?limit=1')).total,'2');assert.equal(H.ok(await C.get('OWNER',BASE+'/requests?limit=2')).items.length,2);
  foreignGrade=foreign.gradeId;await H.expect(C.post('OWNER',route2+'/grade-requests',assign(foreignGrade)),404);
 });
 await t.test('[示例] assignment CAS race, explicit reviewed UNASSIGNED, no implicit return to grade; history immutable',async()=>{
  const a=H.ok(await C.post('OWNER',route2+'/grade-requests',assign(otherGrade))),b=H.ok(await C.post('OWNER',route2+'/grade-requests',unassign('0')));
  const results=await Promise.all([review(C,'DUAL',route2+'/grade-requests',a,'0'),review(C,'DUAL',route2+'/grade-requests',b,'0')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const lose=results[0].status===200?b:a;H.ok(await deny(C,'DUAL',route2+'/grade-requests',lose,'0'));
  if(results[0].status===200){const q=H.ok(await C.post('OWNER',route2+'/grade-requests',unassign('1')));H.ok(await review(C,'DUAL',route2+'/grade-requests',q,'1'));}
  const none=H.ok(await C.get('OWNER',route2+'/grade'));assert.equal(none.state,'NONE');assert.notEqual(none.assignmentVersion,'0');assert(!Object.hasOwn(none,'gradeId'));
  const h=H.ok(await C.get('OWNER',route2+'/grade-versions?limit=1&afterVersion=0'));assert.equal(h.items.length,1);
  const after=H.ok(await C.get('OWNER',route2+'/grade-versions?afterVersion='+h.items[0].version));assert.equal(after.total,h.total);
 });
 await t.test('[示例] definition version change, explicit inactive and later active do not revive existing assignment; exact old history and reapproval',async()=>{
  const b={expectedVersion:'1',label:'[示例] A 新名',status:'INACTIVE'},q=H.ok(await C.post('OWNER',BASE+'/'+gradeId+'/requests',b));
  H.ok(await review(C,'DUAL',BASE+'/requests',q,'1'));
  let state=H.ok(await C.get('FINANCE',route+'/grade'));assert.equal(state.state,'REVIEW_REQUIRED');assert.equal(state.reason,'GRADE_VERSION_UNAVAILABLE');assert(!Object.hasOwn(state,'gradeId'));
  reverse=H.ok(await C.post('OWNER',BASE+'/'+gradeId+'/requests',{expectedVersion:'2',label:'[示例] A 新名',status:'ACTIVE'}));H.ok(await review(C,'DUAL',BASE+'/requests',reverse,'2'));
  assert.equal(H.ok(await C.get('OWNER',route+'/grade')).state,'REVIEW_REQUIRED');assert.equal(H.ok(await C.get('OWNER',BASE+'/'+gradeId+'/versions/1')).status,'ACTIVE');
  const a=H.ok(await C.post('OWNER',route+'/grade-requests',assign(gradeId,'1','3')));H.ok(await review(C,'DUAL',route+'/grade-requests',a,'1'));
  state=H.ok(await C.get('OWNER',route+'/grade'));assert.equal(state.state,'VALID');assert.equal(state.gradeVersion,'3');assert.equal(state.assignmentVersion,'2');
  const row=(await db.read(sql`SELECT approved_ms FROM project_customer_grade_version WHERE org_id=${p.org} AND project_id=${p.project.p1} AND customer_id=${ids.c} AND version=2`))[0];approvedMs=Number(n(row.approved_ms));
 });
 await t.test('[示例] actual approved instant rollback same day and cross-day fail closed, old exact replay stable',async sub=>{
  sub.mock.timers.enable({apis:['Date'],now:approvedMs-1});
  const x=H.ok(await C.get('OWNER',route+'/grade'));assert.equal(x.state,'REVIEW_REQUIRED');assert(!Object.hasOwn(x,'gradeId'));
  await H.expect(C.post('OWNER',route+'/grade-requests',assign(gradeId,'2','3',{validUntilExclusive:D.day(2)})),422);
  assert.equal(H.ok(await review(C,'DUAL',BASE+'/requests',req1,'0',approveKey)).replayed,true);
  sub.mock.timers.setTime(approvedMs-86400000);
  assert.equal(H.ok(await C.get('OWNER',route+'/grade')).state,'REVIEW_REQUIRED');
 });
 await t.test('[示例] actual source CAS change causes review, parent inactive ordinary private404 and Owner historical frontier',async()=>{
  const q=H.ok(await C.post('OWNER',route+'/grade-requests',assign(gradeId,'2','3',{validUntilExclusive:D.day(5)})));staleReq=q;
  const link=master+'/projects/'+p.project.p1+'/customer-links/'+ids.c;
  H.ok(await H.http(ep,'PATCH',link,{...C.head('OWNER','MINI',true),'idempotency-key':u()},{expectedVersion:'1',validFrom:D.day(-1)}));
  let out=H.ok(await C.get('OWNER',route+'/grade'));assert.equal(out.state,'REVIEW_REQUIRED');assert.equal(out.reason,'PARENT_VERSION_CHANGED');
  await H.expect(review(C,'DUAL',route+'/grade-requests',staleReq,'2'),409);H.ok(await deny(C,'DUAL',route+'/grade-requests',staleReq,'2'));
  H.ok(await H.http(ep,'PATCH',link,{...C.head('OWNER','MINI',true),'idempotency-key':u()},{expectedVersion:'2',status:'INACTIVE'}));
  await H.expect(C.get('OWNER',route+'/grade'),404);assert.equal(H.ok(await C.get('OWNER',route+'/grade-versions')).frontier.linkStatus,'INACTIVE');
  H.ok(await H.http(ep,'PATCH',link,{...C.head('OWNER','MINI',true),'idempotency-key':u()},{expectedVersion:'3',status:'ACTIVE'}));
  out=H.ok(await C.get('OWNER',route+'/grade'));assert.equal(out.state,'REVIEW_REQUIRED');assert.equal(out.linkVersion,'4');
  const newReq=H.ok(await C.post('OWNER',route+'/grade-requests',assign(gradeId,'2','3',{expectedLinkVersion:'4',validUntilExclusive:D.day(1)})));
  H.ok(await review(C,'DUAL',route+'/grade-requests',newReq,'2'));
 });
 await t.test('[示例] true 004 current-version future audit after clock rollback waits for review; historical assignment exact replay unchanged',async sub=>{
  const row=(await db.read(sql`SELECT occurred_ms FROM master_audit_event WHERE org_id=${p.org} AND project_id=${p.project.p1} AND customer_id=${ids.c} AND operation='LINK_PATCH' AND after_version=4`))[0];
  assert(row);sub.mock.timers.enable({apis:['Date'],now:Number(n(row.occurred_ms))-1});
  const x=H.ok(await C.get('OWNER',route+'/grade'));assert.equal(x.state,'REVIEW_REQUIRED');assert.equal(x.reason,'PARENT_TIME_UNAVAILABLE');assert(!Object.hasOwn(x,'gradeId'));
  assert.equal(H.ok(await C.post('OWNER',route+'/grade-requests',assign(gradeId),assignKey)).replayed,true);
 });
 await t.test('[示例] same actual approval millisecond can seal two sequential definition versions, not ambiguous overlap',async sub=>{
  const at=Date.now()+1;sub.mock.timers.enable({apis:['Date'],now:at});
  for(const v of ['1','2']){
   const q=H.ok(await C.post('OWNER',BASE+'/'+otherGrade+'/requests',{expectedVersion:v,label:'[示例] 同毫秒 '+v,status:'ACTIVE'}));
   assert.equal(H.ok(await review(C,'DUAL',BASE+'/requests',q,v)).resultVersion,String(Number(v)+1));
  }
  const h=H.ok(await C.get('OWNER',BASE+'/'+otherGrade+'/versions'));assert.equal(h.total,'3');assert.equal(h.items[1].approvedAt,h.items[2].approvedAt);
  assert.equal(H.ok(await C.get('OWNER',BASE+'/'+otherGrade)).version,'3');
 });
 await t.test('[示例] half-open end at Shanghai next day produces REVIEW_REQUIRED not base price or old assignment',async sub=>{
  const future=new Date(D.day(1)+'T00:00:00+08:00').getTime();
  sub.mock.timers.enable({apis:['Date'],now:future});
  const out=H.ok(await C.get('FINANCE',route+'/grade'));assert.equal(out.state,'REVIEW_REQUIRED');assert.equal(out.reason,'ASSIGNMENT_EXPIRED');assert(!Object.hasOwn(out,'gradeId'));
 });
 await t.test('[示例] real independently approved sealed version cannot survive missing audit; actual duplicate audit rollback is atomic',async()=>{
  const q=H.ok(await C.post('OWNER',BASE+'/requests',create('EX_AUDIT_FAILURE')));
  const req=(await db.read(sql`SELECT * FROM customer_grade_request WHERE id=${q.id}`))[0];
  const before=await snapshot(db,NEW),ledger=await D.ledger(db);
  let wrongPointerInserted=false;
  await assert.rejects(db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO customer_grade_decision(id,org_id,request_id,kind,expected_version,maker_id,reviewer_id,operation,result_version,reason,decided_ms,decided_day,event_id,approved_grade_id,approved_project_id,approved_customer_id)
 VALUES(${u()},${p.org},${q.id},'CATALOG',0,${p.user.OWNER},${p.user.DUAL},'APPROVED',1,NULL,${n(req.created_ms)},${req.created_day},${u()},${otherGrade},NULL,NULL)`);
   wrongPointerInserted=true;
  }));
  assert.equal(wrongPointerInserted,false);
  assert.deepEqual(await snapshot(db,NEW),before);
  // Real distinct eligible reviewer, valid expected version, but no actual event/command:
  // automatic decision seal would create real identity/version unless deferred event FK rolls all back.
  await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO customer_grade_decision(id,org_id,request_id,kind,expected_version,maker_id,reviewer_id,operation,result_version,reason,decided_ms,decided_day,event_id,approved_grade_id,approved_project_id,approved_customer_id)
  VALUES(${u()},${p.org},${q.id},'CATALOG',0,${p.user.OWNER},${p.user.DUAL},'APPROVED',1,NULL,${n(req.created_ms)},${req.created_day},${u()},${q.gradeId},NULL,NULL)`)));
  assert.deepEqual(await snapshot(db,NEW),before);
  const service=new CustomerGrades(svc),scope=CustomerGrades.catalogScope();
  await assert.rejects(service.change({channel:'MINI',token:tokens['DUAL:MINI'],csrfToken:undefined},scope,'APPROVED',q.id,{expectedVersion:'0'},u(),q.auditEventId));
  assert.deepEqual(await snapshot(db,NEW),before);assert.deepEqual(await D.ledger(db),ledger);
  assert.equal(H.ok(await C.get('OWNER',BASE+'/requests/'+q.id)).status,'PENDING_REVIEW');
  assert.equal(H.ok(await review(C,'DUAL',BASE+'/requests',q,'0')).resultVersion,'1');
 });
 await t.test('[示例] real SQL source guard directly refuses forged old parent version, foreign grade and pre-head approval time before insert',async()=>{
  const version=H.ok(await C.get('OWNER',route2+'/grade-versions')).frontier.currentVersion;
  const q=H.ok(await C.post('OWNER',route2+'/grade-requests',assign(gradeId,version,'3')));
  const r=(await db.read(sql`SELECT * FROM customer_grade_request WHERE id=${q.id}`))[0];
  const head=(await db.read(sql`SELECT v.approved_ms,v.approved_day FROM project_customer_grade h JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version WHERE h.org_id=${p.org} AND h.project_id=${p.project.p2} AND h.customer_id=${ids.c}`))[0];
  const before=await snapshot(db,NEW);
  async function forged(grade,gv,lv,ms,date){
   let inserted=false;
   await assert.rejects(db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO customer_grade_request(id,org_id,kind,code,label,state,grade_id,project_id,customer_id,expected_version,expected_project_version,expected_customer_version,expected_link_version,expected_grade_version,valid_until_exclusive,maker_id,created_ms,created_day,event_id,event_operation)
    VALUES(${u()},${p.org},'ASSIGNMENT',NULL,NULL,'ASSIGNED',${grade},${p.project.p2},${ids.c},${n(r.expected_version)},1,1,${lv},${gv},NULL,${p.user.OWNER},${ms},${date},${u()},'REQUESTED')`);
    inserted=true;
   }));
   assert.equal(inserted,false,'must reject at source guard, not just missing deferred audit at commit');
  }
  await forged(gradeId,3n,99n,n(r.created_ms),r.created_day);
  await forged(foreignGrade,1n,1n,n(r.created_ms),r.created_day);
  await forged(gradeId,3n,1n,n(head.approved_ms)-1n,head.approved_day);
  assert.deepEqual(await snapshot(db,NEW),before);
 });
 await t.test('[示例] current maker lost OWNER eligibility cannot approve, independent valid reviewer may close',async()=>{
  oldMaker=H.ok(await C.post('DUAL',BASE+'/requests',create('EX_LOST')));
  await db.transaction(tx=>tx.execute(sql`DELETE FROM user_role WHERE org_id=${p.org} AND user_id=${p.user.DUAL} AND role_code='OWNER'`));
  await H.expect(review(C,'OWNER',BASE+'/requests',oldMaker,'0'),422);
  assert.equal(H.ok(await deny(C,'OWNER',BASE+'/requests',oldMaker,'0')).status,'REJECTED');
  await H.expect(C.get('DUAL',BASE),401);await D.login(ep,p,tokens,['DUAL']);await H.expect(C.get('DUAL',BASE),404);
 });
 await t.test('[示例] actual DB maintenance guards, immutable history and atomic failure of audit with no grade or ledger side effect',async()=>{
  const before=await snapshot(db,NEW),ledger=await D.ledger(db);
  for(const name of NEW){
   await assert.rejects(db.transaction(tx=>tx.execute(raw('DELETE FROM '+name))));
   if(db.dialect==='postgres')await assert.rejects(db.transaction(tx=>tx.execute(raw('TRUNCATE TABLE '+name+' CASCADE'))));
  }
  for(const command of [sql`UPDATE customer_grade SET current_version=99 WHERE id=${gradeId}`,sql`UPDATE customer_grade_version SET label='fake' WHERE grade_id=${gradeId}`,sql`UPDATE project_customer_grade SET current_version=100 WHERE org_id=${p.org}`,sql`UPDATE project_customer_grade_version SET grade_version=999 WHERE org_id=${p.org}`,sql`UPDATE customer_grade_event SET operation='REJECTED' WHERE org_id=${p.org}`])await assert.rejects(db.transaction(tx=>tx.execute(command)));
  if(db.dialect==='sqlite')await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT OR REPLACE INTO customer_grade SELECT * FROM customer_grade WHERE id=${gradeId}`)));
  assert.deepEqual(await snapshot(db,NEW),before);assert.deepEqual(await D.ledger(db),ledger);
  const q=H.ok(await C.post('OWNER',BASE+'/requests',create('EX_ORPHAN')));
  const r=(await db.read(sql`SELECT * FROM customer_grade_request WHERE id=${q.id}`))[0];
  const prior=await snapshot(db,NEW);
  await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO customer_grade_decision(id,org_id,request_id,kind,expected_version,maker_id,reviewer_id,operation,result_version,reason,decided_ms,decided_day,event_id,approved_grade_id,approved_project_id,approved_customer_id)
 VALUES(${u()},${p.org},${q.id},'CATALOG',0,${p.user.OWNER},${p.user.OWNER},'APPROVED',1,NULL,${n(r.created_ms)},${r.created_day},${u()},${q.gradeId},NULL,NULL)`)));
  assert.deepEqual(await snapshot(db,NEW),prior);
  assert.deepEqual(await D.ledger(db),ledger);
 });
 await t.test('[示例] strict HTTP Web origin/CSRF and Mini exclusive bearer, pagination, historical request audit not copying label',async()=>{
  const b=create('EX_PRIVATE');
  await H.expect(H.http(ep,'POST',BASE+'/requests',{...C.head('OWNER','WEB',true),'origin':'https://invalid.example','idempotency-key':u()},b),403);
  await H.expect(H.http(ep,'POST',BASE+'/requests',{...C.head('OWNER','WEB',true),'x-csrf-token':'invalid','idempotency-key':u()},b),403);
  await H.expect(H.http(ep,'POST',BASE+'/requests',{...C.head('OWNER','MINI',true),'x-csrf-token':'invalid','idempotency-key':u()},b),403);
  await H.expect(C.get('OWNER',BASE+'?limit=201'),400);await H.expect(C.get('OWNER',route+'/grade?date=2000-01-01'),400);
  const prior=await snapshot(db,NEW);
  H.ok(await C.get('OWNER',route+'/grade-requests?limit=1'));H.ok(await C.get('OWNER',BASE+'/requests?limit=1'));
  assert.deepEqual(await snapshot(db,NEW),prior);
  const events=await db.read(sql`SELECT * FROM customer_grade_event WHERE org_id=${p.org}`);assert(events.length>0);assert(!stable(events).includes('[示例]'));
 });
}

export async function runGradeUpgrade(t,fixture,createFixture){
 let authClock=Date.now();
 const {db,evidenceStore:store}=fixture,p=H.plan(),tokens={},svc=AuthSessions.fixture(db,CONFIRM,randomBytes(32),()=>authClock),roles=['OWNER','DUAL','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON','MIXED','NOROLE','FOREIGN_OWNER'];
 let ep,C,ids,receipt,oldManifest,newManifest,target,targetEp,oldTarget,oldRevoked,title,postKey,postBody;
 const retained=['organization','project','project_profile','customer','project_customer','warehouse','warehouse_profile','project_warehouse','sku','sku_unit','sku_unit_version','project_sku','supplier','manufacturer','project_supplier','supplier_manufacturer','user_role','project_member','warehouse_member','doc_header','doc_line','purchase_order','purchase_order_revision','purchase_order_revision_line','purchase_order_event','purchase_order_command','receipt_arrival','receipt_arrival_revision','receipt_arrival_revision_line','receipt_arrival_event','receipt_arrival_fact','receipt_arrival_report_ref','receipt_source_guard','production_lot','compliance_rule_request','compliance_rule_revision','compliance_rule_decision','receipt_disposition','receipt_disposition_event','receipt_disposition_report_ref','receipt_disposition_title_proof','receipt_disposition_evidence_check','attachment','evidence_record','evidence_version','evidence_event','feature_catalog','feature_flag','feature_flag_request','feature_flag_request_role','feature_flag_decision','feature_flag_revision','feature_config_event','feature_config_command','goods_receipt','goods_receipt_source_guard','cost_layer','stock_move','open_item','posting_event','journal_event','journal_line','idempotency','outbox'];
 const root='/api/v1/core/projects/'+p.project.p1+'/warehouses/'+p.warehouse.w1;
 t.after(async()=>{try{if(targetEp)await targetEp.app.close();if(ep)await ep.app.close();if(target)await target.close();if(oldTarget)await oldTarget.close();}finally{await fixture.close();}});
 await t.test('[示例] genuine nonempty 014 GR, cost/AP/GL, 011 disabled feature and D2 reviewed proof, live old roles',async()=>{
  await H.seed(db,p);ids=await seedCustomers(db,p);await addMixed(db,p);
  await db.transaction(async tx=>{
   await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE')`);
   await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${p.project.p1})`);
   await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${p.user.DUAL},'WAREHOUSE',${p.warehouse.w1})`);
  });
  await H.credentials(db,p,roles);await H.seedPosting(db,p);ep=await H.endpoint(svc,store);C=D.clients(ep,tokens);await D.login(ep,p,tokens,roles);
  const fq=H.ok(await C.post('OWNER','/api/v1/core/features/delivery.prices/requests',{expectedVersion:'0',state:'DISABLED',allowedRoles:['SALESPERSON']}));
  H.ok(await C.post('DUAL','/api/v1/core/features/delivery.prices/requests/'+fq.id+'/approve',{expectedVersion:'0'},u(),'MINI'));
  oldRevoked=await H.login(ep,p,'OWNER','MINI');
  H.ok(await H.http(ep,'POST','/api/v1/auth/mini/logout',{authorization:'Bearer '+oldRevoked},{}));
  await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+oldRevoked}),401);
  await D.approvePolicy(C,p);
  const x=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE'),y=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE'),z=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT');
  title=await D.upload(C,ep,p);
  const po=await D.approvedPo(C,p,p.project.p1,p.warehouse.w1,'10000');const arr=await D.arrival(C,p,po,'10000','10000','0');
  const dis=D.receive(await D.begin(C,arr,D.input(arr,10000,'READY_OWNED_QUALIFIED',[x.ref,y.ref,z.ref])),1,'SUBMITTED');
  D.receive(await D.decide(C,arr,dis,'quality-review','ADMIN',D.qualityBody(1),u(),'MINI'),2,'QUALITY_REVIEWED');
  D.receive(await D.decide(C,arr,dis,'finance-review','FINANCE',D.financeBody(2,title)),3,'FINANCE_REVIEWED');
  const approved=D.receive(await D.decide(C,arr,dis,'approve','OWNER',{expectedVersion:'3'},u(),'MINI'),4,'APPROVED');
  postKey=u();postBody={dispositionId:approved.id,expectedApprovalVersion:'4',qtyE3:'10000',expectedPostedQtyE3:'0'};
  receipt=H.ok(await C.post('DUAL',root+'/goods-receipts',postBody,postKey,'MINI'));
  for(const name of ['goods_receipt','cost_layer','stock_move','open_item'])assert.equal((await db.read(raw('SELECT * FROM '+name))).length,1);
  assert((await db.read(sql`SELECT * FROM journal_line WHERE posting_id=${receipt.postingId}`)).length>=2);
  oldManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(oldManifest.schema.length,14);assert.equal(oldManifest.format,'XPH_EVIDENCE_V3');assert.equal(oldManifest.titleProofBindings.length,1);
  await H.expect(C.get('OWNER',BASE),404);await H.expect(C.get('OWNER',path(p.project.p1,ids.c)+'/grade'),404);
 });
 await t.test('[示例] actual 14→15 preserves every retained business row/checksum, exactly affected OWNER/FINANCE/SALESPERSON authVersion +1',async()=>{
  const securityTables=['employee_credential','auth_session','login_rate_bucket','auth_audit_event'],securityBefore=await snapshot(db,securityTables);
  const before=await snapshot(db,retained),users=await db.read(sql`SELECT * FROM app_user ORDER BY id`),history=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  const affected=new Set((await db.read(sql`SELECT DISTINCT user_id FROM user_role WHERE role_code IN ('OWNER','FINANCE','SALESPERSON')`)).map(r=>r.user_id));
  const oldActions=ACTION_CODES.filter(a=>!gradeAction(a)&&!afterGradeAction(a));
  assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),oldActions.sort());
  assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code),oldActions.flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
  await fixture.migrate();
  const next=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(next.length,15);assert.equal(next[14].migration_name,'20261230001500_core_customer_grade');assert.deepEqual(next.slice(0,14),history);
  const expected=users.map(x=>({...x,auth_version:db.dialect==='sqlite'?n(x.auth_version)+(affected.has(x.id)?1n:0n):String(n(x.auth_version)+(affected.has(x.id)?1n:0n))}));
  assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
  assert.deepEqual(await snapshot(db,retained),before);assert.deepEqual(await snapshot(db,securityTables),securityBefore);assert.deepEqual(await counts(db),Array(8).fill(0n));
  assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),ACTION_CODES.filter(a=>!afterGradeAction(a)).sort());
  assert.deepEqual((await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code),ACTION_CODES.filter(a=>!afterGradeAction(a)).flatMap(a=>definition(a).roles.map(r=>r+':'+a)).sort());
  await fixture.migrate();assert.deepEqual(await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),next);
  assert.deepEqual(await snapshot(db,retained),before);assert.deepEqual(await snapshot(db,securityTables),securityBefore);assert.deepEqual((await db.read(sql`SELECT * FROM app_user ORDER BY id`)).map(x=>({...x})),expected);
  for(const r of roles)for(const ch of ['WEB','MINI']){
   const req=C.get(r,'/api/v1/auth/'+ch.toLowerCase()+'/me',ch);
   if(affected.has(p.user[r]))await H.expect(req,401);else assert.equal(H.ok(await req).userId,p.user[r]);
  }
  await H.expect(H.http(ep,'GET','/api/v1/auth/mini/me',{authorization:'Bearer '+oldRevoked}),401);
  // Advance only the trusted fixture service clock beyond the real five-minute quota window,
  // AFTER checking old tokens. No production clock or limiter configuration changed.
  authClock+=300001;
  for(const r of roles.filter(r=>affected.has(p.user[r])))await D.login(ep,p,tokens,[r]);
  assert.equal(H.ok(await C.get('OWNER',path(p.project.p1,ids.c)+'/grade')).state,'NONE');
  assert.equal(H.ok(await C.get('FINANCE',path(p.project.p1,ids.c)+'/grade','MINI')).state,'NONE');
  assert.equal(H.ok(await C.get('OWNER',BASE)).total,'0');
  assert.equal(H.ok(await C.get('FINANCE',path(p.project.p1,ids.c),'MINI')).item.linkVersion,'1');
  const replay=H.ok(await C.post('DUAL',root+'/goods-receipts',postBody,postKey,'MINI'));assert.equal(replay.replayed,true);assert.equal(replay.receiptId,receipt.receiptId);assert.equal(replay.postingId,receipt.postingId);
  assert.equal(H.ok(await C.get('FINANCE','/api/v1/core/projects/'+p.project.p1+'/payables')).total,'1');
  assert.equal(H.ok(await C.get('WAREHOUSE',root+'/inventory-layers')).total,'1');
  const features=H.ok(await C.get('OWNER','/api/v1/core/features')).items.filter(x=>x.registryStatus==='NOT_IMPLEMENTED');
  assert.equal(features.length,27);assert(features.every(x=>x.state==='DISABLED'&&x.canEnable===false));
  assert.equal(H.ok(await C.get('OWNER','/api/v1/core/features/delivery.prices')).registryStatus,'NOT_IMPLEMENTED');
  assert.deepEqual(await snapshot(db,retained),before);
 });
 await t.test('[示例] actual 15 V3 byte restore includes prior D2 original title and reports; 14/15 mismatch rejected',async()=>{
  newManifest=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(newManifest.schema.length,15);assert.deepEqual(newManifest.schema.slice(0,14),oldManifest.schema);
  assert.deepEqual(newManifest.objects,oldManifest.objects);assert.deepEqual(newManifest.bindings,oldManifest.bindings);assert.deepEqual(newManifest.titleProofBindings,oldManifest.titleProofBindings);
  oldTarget=await createFixture({throughGoodsReceiptPosting:true});await H.seed(oldTarget.db,p);
  await assert.rejects(restoreEvidenceFixture(db,store,oldTarget.db,oldTarget.evidenceStore,newManifest,CONFIRM));
  target=await createFixture({throughGrade:true});await H.seed(target.db,p);await H.credentials(target.db,p,['OWNER','DUAL','PURCHASER','WAREHOUSE']);
  await D.cloneEvidenceReferences(db,target.db);
  targetEp=await H.endpoint(AuthSessions.fixture(target.db,CONFIRM,randomBytes(32)),target.evidenceStore);
  const tt={};await D.login(targetEp,p,tt,['OWNER','DUAL','PURCHASER','WAREHOUSE']);const T=D.clients(targetEp,tt);
  await D.approvePolicy(T,p);const targetPo=await D.approvedPo(T,p,p.project.p1,p.warehouse.w1,'10000'),targetArrival=await D.arrival(T,p,targetPo,'10000','10000','0');
  await D.cloneTitleReference(db,target.db,newManifest.titleProofBindings[0],targetArrival);
  assert.deepEqual(await restoreEvidenceFixture(db,store,target.db,target.evidenceStore,newManifest,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
  assert.deepEqual(await buildEvidenceManifest(target.db,target.evidenceStore,CONFIRM),newManifest);
  assert.deepEqual(await buildEvidenceManifest(db,store,CONFIRM),newManifest);
 });
 await t.test('[示例] populated 15→16: real approved G1, GR/AP, old sales header, 6-role sessions, exact checksums and 15/16 V3 restore boundaries',async()=>{
  const so='/api/v1/core/projects/'+p.project.p1+'/sales-orders';
  await H.expect(C.get('OWNER',so),404);
  const g=H.ok(await C.post('OWNER',BASE+'/requests',create('EX_UPGRADE16')));
  H.ok(await review(C,'DUAL',BASE+'/requests',g,'0'));
  const cr=H.ok(await C.post('OWNER',path(p.project.p1,ids.c)+'/grade-requests',assign(g.gradeId)));
  H.ok(await review(C,'DUAL',path(p.project.p1,ids.c)+'/grade-requests',cr,'0'));
  const legacyId=u();await db.transaction(tx=>tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES(${legacyId},${p.org},${p.project.p1},'SALES_ORDER','EX-LEGACY-S1','DRAFT',1,${p.user.SALESPERSON},NULL)`));
  const h=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`),all=[...new Set([...retained,...NEW,'app_user','employee_credential','auth_session','auth_audit_event','login_rate_bucket'])],before=await snapshot(db,all);
  await fixture.migrate({throughManualSalesOrder:true});const after=await db.read(sql`SELECT migration_name,checksum FROM _prisma_migrations ORDER BY migration_name`);
  assert.equal(after.length,16);assert.deepEqual(after.slice(0,15),h);assert.equal(after[15].migration_name,'20261230001600_core_manual_sales_order');
  assert.deepEqual(await snapshot(db,all),before);
  assert.deepEqual(await snapshot(db,['sales_order','sales_order_event','sales_order_command']),[[],[],[]]);assert.equal(H.ok(await C.get('OWNER',so)).total,'0');await H.expect(C.get('OWNER',so+'/'+legacyId),404);
  for(const role of ROLE_CODES)for(const channel of ['WEB','MINI'])assert.equal(H.ok(await C.get(role,'/api/v1/auth/'+channel.toLowerCase()+'/me',channel)).userId,p.user[role]);
  const m=await buildEvidenceManifest(db,store,CONFIRM);assert.equal(m.format,'XPH_EVIDENCE_V3');assert.equal(m.schema.length,16);assert.deepEqual(m.objects,newManifest.objects);assert.deepEqual(m.titleProofBindings,newManifest.titleProofBindings);
  await assert.rejects(restoreEvidenceFixture(db,store,target.db,target.evidenceStore,m,CONFIRM));await assert.rejects(restoreEvidenceFixture(target.db,target.evidenceStore,db,store,newManifest,CONFIRM));
  const dst=await createFixture({throughManualSalesOrder:true});let dep;
  try{
   await H.seed(dst.db,p);await H.credentials(dst.db,p,['OWNER','DUAL','PURCHASER','WAREHOUSE']);await D.cloneEvidenceReferences(db,dst.db);
   dep=await H.endpoint(AuthSessions.fixture(dst.db,CONFIRM,randomBytes(32)),dst.evidenceStore);const tt={};await D.login(dep,p,tt,['OWNER','DUAL','PURCHASER','WAREHOUSE']);const T=D.clients(dep,tt);
   await D.approvePolicy(T,p);const po=await D.approvedPo(T,p,p.project.p1,p.warehouse.w1,'10000'),arr=await D.arrival(T,p,po,'10000','10000','0');
   await D.cloneTitleReference(db,dst.db,m.titleProofBindings[0],arr);
   await assert.rejects(restoreEvidenceFixture(target.db,target.evidenceStore,dst.db,dst.evidenceStore,newManifest,CONFIRM)); // destination is empty, only schema differs
   assert.deepEqual(await restoreEvidenceFixture(db,store,dst.db,dst.evidenceStore,m,CONFIRM),{missingIds:[],corruptIds:[],orphanKeys:[]});
   assert.deepEqual(await buildEvidenceManifest(dst.db,dst.evidenceStore,CONFIRM),m);
  }finally{try{if(dep)await dep.app.close();}finally{await dst.close();}}
 });
}
