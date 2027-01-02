import test from 'node:test';
import assert from 'node:assert/strict';
import {runIsolatedRecoveryDrill} from './recovery-drill/scenario.mjs';
test('SQLite [示例] C-B6a independently restore a real populated fixture DB and actual evidence; compare all tables and authenticate fresh roles',async()=>{
 const report=await runIsolatedRecoveryDrill('sqlite');
 assert.equal(report.status,'VERIFIED');assert.equal(report.checks.integrity.kind,'SQLITE_ENGINE');
 assert.equal(report.checks.restoredRoles.freshLogins,14);assert(report.checks.incompletePackageRejected);
});
