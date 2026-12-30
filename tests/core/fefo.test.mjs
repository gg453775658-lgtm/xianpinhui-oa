import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runFefoSuite,runFefoUpgrade} from './fefo-suite.mjs';
test('SQLite actual OA014-B scoped current quality and FEFO candidate reads',async t=>runFefoSuite(t,await createSQLiteFixture()));
test('SQLite actual populated 14→15 read eligibility and unchanged V3 restore',async t=>runFefoUpgrade(t,await createSQLiteFixture({throughGoodsReceiptPosting:true}),createSQLiteFixture));
