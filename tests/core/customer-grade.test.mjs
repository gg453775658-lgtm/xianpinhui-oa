import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runGradeSuite,runGradeUpgrade} from './customer-grade-suite.mjs';
test('SQLite real 015 customer grade, independent approvals, current source and scope',async t=>runGradeSuite(t,await createSQLiteFixture()));
test('SQLite actual populated 14→15 preserves posting, old roles and V3 source originals',async t=>runGradeUpgrade(t,await createSQLiteFixture({throughGoodsReceiptPosting:true}),createSQLiteFixture));
