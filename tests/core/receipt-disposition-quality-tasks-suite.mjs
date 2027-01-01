import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {AuthSessions,sql} from '../../packages/db/dist/index.js';
import {featureFixtureHelpers as H} from './purchase-order-suite.mjs';
import {goodsReceiptFixtureHelpers as D} from './receipt-disposition-suite.mjs';
const CONFIRM='ISOLATED_TEST_ONLY',root='/api/v1/core/my/receipt-quality-tasks';
const stable=x=>JSON.stringify(x,(_k,v)=>typeof v==='bigint'?v.toString():v);
const facts=['auth_audit_event','auth_session','app_user','user_role','project_member','warehouse_member','receipt_disposition','receipt_disposition_event','receipt_disposition_command','receipt_disposition_report_ref','receipt_disposition_evidence_check','receipt_disposition_title_proof','receipt_disposition_source_guard','compliance_rule','evidence_version','evidence_event','attachment','doc_header','doc_line','posting_event','journal_line','journal_event','idempotency','outbox','stock_move','cost_layer','open_item'];
async function snapshot(db){
 return Promise.all(facts.map(async name=>(await db.read({sqlite:'SELECT * FROM '+name,postgres:'SELECT * FROM '+name,values:[]})).map(stable).sort()));
}
export async function runQualityTasks(fixture){
 const {db,evidenceStore:store}=fixture,p=H.plan(),{p1,p2}=p.project,{w1,w2}=p.warehouse;
 const users=['ADMIN','WAREHOUSE','PURCHASER','FINANCE','OWNER','DUAL','BUYER2','ONLY_PROJECT','MIXED','FOREIGN_OWNER','SALESPERSON','NOROLE'];
 let ep;
 try{
  await H.seed(db,p);await H.credentials(db,p,users);
  await db.transaction(async tx=>{
   for(const [r,projects,warehouses] of [['WAREHOUSE',[p1],[w1]],['FINANCE',[p1],[w1]],['BUYER2',[p1],[w2]],['ONLY_PROJECT',[p1],[]],['MIXED',[p1],[]]]){
    const u=p.user[r];await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${u},'ADMIN')`);
    for(const project of projects)await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${u},'ADMIN',${project})`);
    for(const warehouse of warehouses)await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${u},'ADMIN',${warehouse})`);
   }
  });
  ep=await H.endpoint(AuthSessions.fixture(db,CONFIRM,randomBytes(32),Date.now),store);
  const tokens={};await D.login(ep,p,tokens,users);const C=D.clients(ep,tokens);
  const taskList=async(role,channel='WEB',query='')=>H.ok(await C.get(role,root+query,channel));
  for(const role of ['OWNER','PURCHASER','SALESPERSON','FOREIGN_OWNER','NOROLE'])await H.expect(C.get(role,root),403);
  for(const role of ['ADMIN','BUYER2','ONLY_PROJECT','MIXED'])assert.deepEqual((({items,total})=>({items,total}))(await taskList(role)),{items:[],total:'0'});
  await H.expect(C.get('ADMIN','/api/v1/core/master/warehouses'),403);
  await H.expect(C.get('ADMIN','/api/v1/core/master/projects/'+p1+'/warehouses'),404);
  await D.approvePolicy(C,p);
  // Use the existing route from the fixture helper for a second project without
  // creating a second organization or changing any business domain privilege.
  const pForSecond={...p,project:{...p.project,p1:p2}};
  await D.approvePolicy(C,pForSecond);
  const makeRefs=async project=>{
   const subject=await D.evidence(C,ep,p,'SUPPLIER_BUSINESS_LICENSE',{project}),factory=await D.evidence(C,ep,p,'MANUFACTURER_SC_LICENSE',{project}),batch=await D.evidence(C,ep,p,'BATCH_INSPECTION_REPORT',{project});
   return [subject.ref,factory.ref,batch.ref];
  };
  const refs=await makeRefs(p1),refs2=await makeRefs(p2);
  const a=await D.arrival(C,p,await D.approvedPo(C,p,p1,w1), '8000','8000','0');
  const b=await D.arrival(C,p,await D.approvedPo(C,p,p1,w2), '5000','5000','0');
  const c=await D.arrival(C,p,await D.approvedPo(C,p,p2,w1), '5000','5000','0');
  const make=async(a,qty,target,rs)=>D.receive(await D.begin(C,a,D.input(a,qty,target,rs)),1,'SUBMITTED');
  const primary=await make(a,1000,'READY_OWNED_QUALIFIED',refs),
   hold=await make(a,1000,'READY_OWNED_QUARANTINE',refs.slice(0,2)),
   reject=await make(a,1000,'REJECTED',[]),
   finished=await make(a,1000,'READY_OWNED_QUALIFIED',refs),
   pendingFinance=await make(a,1000,'READY_OWNED_QUALIFIED',refs),
   elsewhere=await make(b,1000,'READY_OWNED_QUALIFIED',refs),
   otherProject=await make(c,1000,'READY_OWNED_QUALIFIED',refs2);
  D.receive(await D.decide(C,a,finished,'quality-review','ADMIN',D.qualityBody(1)),2,'QUALITY_REVIEWED');
  D.receive(await D.decide(C,a,reject,'approve','OWNER',{expectedVersion:'1'}),2,'APPROVED');
  const title=await D.upload(C,ep,p);
  D.receive(await D.decide(C,a,pendingFinance,'finance-review','FINANCE',D.financeBody(1,title)),2,'FINANCE_REVIEWED');
  // Change actual ADMIN assignments after the documents exist. Roles from other
  // teams continue to be unaffected in this isolated synthetic organization.
  await db.transaction(async tx=>{
   await tx.execute(sql`DELETE FROM project_member WHERE org_id=${p.org} AND user_id=${p.user.ADMIN} AND role_code='ADMIN' AND project_id<>${p1}`);
   await tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${p.org} AND user_id=${p.user.ADMIN} AND role_code='ADMIN' AND warehouse_id<>${w1}`);
  });
  await H.expect(C.get('ADMIN',root),401);await D.login(ep,p,tokens,['ADMIN']);
  const before=await snapshot(db),beforeEvidence=await H.ok(await C.get('ADMIN','/api/v1/auth/web/me'));
  assert.equal(beforeEvidence.userId,p.user.ADMIN);
  const result=await taskList('ADMIN'),expected=[primary.id,hold.id,pendingFinance.id].sort();
  assert.equal(result.total,'3');assert.deepEqual(result.items.map(t=>t.dispositionId),expected);
  for(const row of result.items){
   assert.deepEqual(Object.keys(row).sort(),['dispositionId','projectId','warehouseId','version','target','createdAt','taskKind','status','currentReadinessNotEvaluated'].sort());
   assert.equal(row.projectId,p1);assert.equal(row.warehouseId,w1);assert.equal(row.taskKind,'RECEIPT_QUALITY_REVIEW');assert.equal(row.status,'PENDING_REVIEW');assert.equal(row.currentReadinessNotEvaluated,true);
   assert.ok(Number.isFinite(Date.parse(row.createdAt)));assert.equal(row.version,row.dispositionId===pendingFinance.id?'2':'1');
  }
  assert.deepEqual((await taskList('ADMIN','MINI')).items,result.items);
  for(const limit of [1,50,200]){
   const page=await taskList('ADMIN','WEB','?limit='+limit);
   assert.equal(page.total,'3');assert.deepEqual(page.items.map(x=>x.dispositionId),expected.slice(0,limit));
  }
  const next=await taskList('ADMIN','WEB','?limit=1&after='+expected[0]);assert.equal(next.total,'3');assert.equal(next.items[0].dispositionId,expected[1]);
  assert.equal((await taskList('ADMIN','MINI','?after='+expected.at(-1))).items.length,0);
  const second=await taskList('BUYER2','MINI');assert.equal(second.total,'1');assert.deepEqual(second.items.map(x=>x.dispositionId),[elsewhere.id]);
  for(const role of ['WAREHOUSE','ONLY_PROJECT','MIXED'])assert.equal((await taskList(role)).total,'0');
  const finance=await taskList('FINANCE');assert.deepEqual(finance.items.map(x=>x.dispositionId),[primary.id,hold.id].sort());
  assert.ok(!result.items.some(q=>q.dispositionId===finished.id||q.dispositionId===reject.id||q.dispositionId===otherProject.id));
  assert.deepEqual(await snapshot(db),before);
  await H.expect(C.get('ADMIN',root+'?limit=0'),400);await H.expect(C.get('ADMIN',root+'?limit=201'),400);
  // The card is discovery only. Enter the unchanged detail and manually
  // confirm physical inspection at the actual version in the original write flow.
  const row=result.items.find(q=>q.dispositionId===pendingFinance.id),url='/api/v1/core/projects/'+row.projectId+'/warehouses/'+row.warehouseId+'/receipt-dispositions/'+row.dispositionId;
  const detail=H.ok(await C.get('ADMIN',url,'MINI'));assert.equal(detail.version,row.version);
  D.receive(await C.post('ADMIN',url+'/quality-review',D.qualityBody(detail.version),randomUUID(),'MINI'),3,'QUALITY_REVIEWED');
  D.receive(await C.post('OWNER',url+'/approve',{expectedVersion:'3'}),4,'APPROVED');
  assert.equal((await taskList('ADMIN')).total,'2');
  const qualified=H.ok(await C.get('ADMIN',url));assert.equal(qualified.status,'APPROVED');assert.equal(qualified.notInventory,true);assert.equal(qualified.notPosted,true);
  await db.transaction(async tx=>{await tx.execute(sql`UPDATE app_user SET enabled=0 WHERE org_id=${p.org} AND id=${p.user.ADMIN}`);});
  await H.expect(C.get('ADMIN',root),401);
 }finally{if(ep)await ep.app.close();await fixture.close();}
}
