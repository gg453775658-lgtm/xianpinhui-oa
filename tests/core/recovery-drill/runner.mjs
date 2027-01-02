import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,URL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {buildEvidenceManifest,reconcileEvidenceFixture,restoreEvidenceFixture} from '../../../packages/db/dist/index.js';
import {isFixturePrimary,sameLiveFixtureDatabase} from '../../../packages/db/dist/connection.js';
import {assertNotProduction,TEST_CONFIRM} from '../../../packages/db/dist/fixture-guard.js';
import {verifyMigrationHistory} from '../../../packages/db/dist/fixture.js';
import {captureFixtureState,equalState} from './snapshot.mjs';

const assertSame=(a,b,label)=>assert(equalState(a,b),label);
const manifestSame=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),'actual evidence manifest changed');
const noMissing=r=>assert(r.missingIds.length===0&&r.corruptIds.length===0&&r.orphanKeys.length===0,'incomplete or orphaned referenced evidence');
const root=fileURLToPath(new URL('../../../',import.meta.url));
const isolated=fixture=>assert(isFixturePrimary(fixture.db),'isolated primary required');
const distinct=(a,b)=>assert(!sameLiveFixtureDatabase(a.db,b.db)&&a.evidenceStore!==b.evidenceStore,'distinct isolated fixture required');
const reportDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function compiledFiles(directory){
 const files=[];
 for(const e of await readdir(directory,{withFileTypes:true})){
  const path=join(directory,e.name);
  if(e.isDirectory())files.push(...await compiledFiles(path));
  else if(e.isFile()&&e.name.endsWith('.js'))files.push(path);
 }
 return files;
}

// Hash the compiled server packages actually used by the fixture, and record the
// worktree commit separately (never assert a dirty checkout is a released build).
async function buildIdentity(){
 const dirs=['packages/db/dist','packages/contracts/dist','packages/domain/dist','apps/api/dist'];
 const inputs=[];for(const dir of dirs)inputs.push(...await compiledFiles(join(root,dir)));
 assert(inputs.length>0,'compiled fixture packages required');
 const content=[];for(const file of inputs.sort())content.push([relative(root,file),createHash('sha256').update(await readFile(file)).digest('hex')]);
 let commit=null,trackedClean=null;
 try{
  commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  if(!/^[0-9a-f]{40}$/.test(commit))commit=null;
  trackedClean=execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()==='';
 }catch{/* built source archives can omit .git; compiled fingerprint remains actual */}
 return {commit,trackedClean,compiledSha256:reportDigest(content),compiledFileCount:content.length};
}
function evidenceReport(manifest){
 return {format:manifest.format,waterpoint:manifest.waterpoint,schema:manifest.schema.map(v=>({name:v.name,checksum:v.checksum})),
  files:manifest.objects.map(a=>({relativeObject:'objects/'+a.objectKey,sha256:a.sha256,bytes:String(a.byteLength)})).sort((a,b)=>a.relativeObject.localeCompare(b.relativeObject)),
  ...(manifest.outcomeWaterpoint?{outcomeWaterpoint:manifest.outcomeWaterpoint}:{}),
  ...(manifest.cashWaterpoint?{cashWaterpoint:manifest.cashWaterpoint}:{}),
  ...(manifest.invoiceWaterpoint?{invoiceWaterpoint:manifest.invoiceWaterpoint}:{}),
  ...(manifest.draftWaterpoint?{draftWaterpoint:manifest.draftWaterpoint}:{})};
}

// Internal fixture-only integration helper. Callers in scenario.mjs own all
// fresh fixture handles and stop the source application before entry.
// It never accepts a DB name, URL, file path, external artifact or uploaded data.
export async function recoverFromIndependentFixtureSnapshot(source,verifyRestoredRoles){
 assertNotProduction(process.env);isolated(source);
 let backup,target,incomplete,stage='prepare',report,recoveryError;const started=performance.now(),timing={};
 const phase=async(name,work)=>{stage=name;const start=performance.now();const result=await work();timing[name]=Math.round(performance.now()-start);return result;};
 try{
  const {before,manifest,build}=await phase('prepare',async()=>{
   await verifyMigrationHistory(source.db);const build=await buildIdentity();
   const before=await captureFixtureState(source.db);
   const manifest=await buildEvidenceManifest(source.db,source.evidenceStore,TEST_CONFIRM);
   noMissing(await reconcileEvidenceFixture(source.db,source.evidenceStore,TEST_CONFIRM));
   assert(manifest.objects.length>0,'actual referenced synthetic attachments required');
   assertSame(before,await captureFixtureState(source.db),'source changed during preparation');
   return {before,manifest,build};
  });
  let snapshotStart,snapshotEnd;
  const packed=await phase('backup',async()=>{
   snapshotStart=new Date().toISOString();backup=await source.cloneDatabaseForDispatchRestore(TEST_CONFIRM);snapshotEnd=new Date().toISOString();isolated(backup);distinct(source,backup);
   assertSame(before,await captureFixtureState(backup.db),'backup DB differs from snapshot');
   noMissing(await restoreEvidenceFixture(source.db,source.evidenceStore,backup.db,backup.evidenceStore,manifest,TEST_CONFIRM));
   const checked=await buildEvidenceManifest(backup.db,backup.evidenceStore,TEST_CONFIRM);
   manifestSame(manifest,checked);manifestSame(manifest,await buildEvidenceManifest(source.db,source.evidenceStore,TEST_CONFIRM));
   assertSame(before,await captureFixtureState(source.db),'source changed during backup');
   return checked;
  });
  // Restore from the independent backup fixture, not from the original source.
  await phase('restore',async()=>{
   target=await backup.cloneDatabaseForDispatchRestore(TEST_CONFIRM);isolated(target);distinct(backup,target);distinct(source,target);
   await verifyMigrationHistory(target.db);
   noMissing(await restoreEvidenceFixture(backup.db,backup.evidenceStore,target.db,target.evidenceStore,packed,TEST_CONFIRM));
   manifestSame(packed,await buildEvidenceManifest(target.db,target.evidenceStore,TEST_CONFIRM));
   assertSame(before,await captureFixtureState(target.db),'restored full-table/business facts differ');
   assertSame(before,await captureFixtureState(backup.db),'backup changed during restore');
   noMissing(await reconcileEvidenceFixture(target.db,target.evidenceStore,TEST_CONFIRM));
  });
  // A fresh normal fixture copy whose attached file set is absent must fail
  // completeness. A mismatching *synthetic* manifest must also be refused.
  await phase('incompletePackageChecks',async()=>{
   incomplete=await backup.cloneDatabaseForDispatchRestore(TEST_CONFIRM);
   distinct(backup,incomplete);
   await assert.rejects(buildEvidenceManifest(incomplete.db,incomplete.evidenceStore,TEST_CONFIRM));
   const mismatch={...packed,waterpoint:packed.waterpoint==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64)};
   await assert.rejects(restoreEvidenceFixture(backup.db,backup.evidenceStore,incomplete.db,incomplete.evidenceStore,mismatch,TEST_CONFIRM));
   await assert.rejects(buildEvidenceManifest(incomplete.db,incomplete.evidenceStore,TEST_CONFIRM));
   assertSame(before,await captureFixtureState(backup.db),'backup changed after incomplete copy checks');
   const disposable=incomplete;incomplete=undefined;await disposable.close();
  });
  // Exact all-table equality is measured BEFORE new role sessions. Then normal
  // fresh login/read requests may add only session/rate/audit records on the target.
  const roles=await phase('roleReplay',async()=>{
   const result=await verifyRestoredRoles(target);
   const final=await captureFixtureState(target.db);
   assert.equal(JSON.stringify(final.business),JSON.stringify(before.business),'role replay changed financial or stock facts');
   const permitted=new Set(['auth_session','login_rate_bucket','auth_audit_event','attachment_audit_event','evidence_download_audit']);
   for(const [name,value] of Object.entries(before.tables))if(!permitted.has(name))assert.equal(JSON.stringify(final.tables[name]),JSON.stringify(value),'normal restored role replay changed '+name);
   manifestSame(packed,await buildEvidenceManifest(target.db,target.evidenceStore,TEST_CONFIRM));
   manifestSame(manifest,await buildEvidenceManifest(source.db,source.evidenceStore,TEST_CONFIRM));
   assertSame(before,await captureFixtureState(source.db),'original source changed');
   return result;
  });
  const counts=Object.fromEntries(Object.entries(before.tables).map(([name,v])=>[name,v.rows]));
  report={label:'[示例] C-B6a isolated recovery drill',status:'VERIFIED',dialect:source.db.dialect,build,
   snapshot:{from:snapshotStart,to:snapshotEnd,timeZone:'Asia/Shanghai',businessDay:before.business.businessDay,sourceUnchanged:true,actualDbSnapshotAndReferencedAttachments:true},
   checks:{sourceBackupTargetAllTablesEqualBeforeRoleReplay:true,snapshotSha256:before.sha256,tableCounts:counts,integrity:before.integrity,
    business:before.business,evidence:evidenceReport(packed),restoredRoles:roles,incompletePackageRejected:true,mismatchedManifestRejected:true},
   timeMs:{...timing,total:Math.round(performance.now()-started)},completedAt:new Date().toISOString(),
   scope:'Fixture-only temporary independent DB and evidence snapshot; not a portable or persistent production backup, no production RPO/RTO claim.'};
 }catch(error){recoveryError=new Error('Isolated recovery incomplete at '+stage,{cause:error});}
 const errors=[];for(const f of [incomplete,target,backup])if(f)try{await f.close();}catch(error){errors.push(error);}
 if(errors.length){
  const cleanupError=new Error('Isolated recovery incomplete at generated fixture cleanup',{cause:new AggregateError(errors)});
  if(recoveryError)throw new AggregateError([recoveryError,cleanupError],'Isolated recovery and generated fixture cleanup both incomplete');
  throw cleanupError;
 }
 if(recoveryError)throw recoveryError;
 return report;
}
