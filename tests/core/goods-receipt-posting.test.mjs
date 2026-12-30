import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runAllocationTests,runGoodsSuite,runGoodsUpgrade} from './goods-receipt-posting-suite.mjs';
test('Exact cumulative goods receipt integer allocation including signed-int64 and zero-cent boundary',runAllocationTests);
test('SQLite actual OA014 goods receipt atomic posting and private ledgers',async t=>runGoodsSuite(t,await createSQLiteFixture(),createSQLiteFixture));
test('SQLite populated 13→14 keeps real independent approvals, V3 originals and existing sessions',async t=>runGoodsUpgrade(t,await createSQLiteFixture({throughReceiptDisposition:true}),createSQLiteFixture));
