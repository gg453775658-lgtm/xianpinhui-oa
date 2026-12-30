import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDispositionSuite,runDispositionUpgrade,runDispositionClockSuite} from './receipt-disposition-suite.mjs';
test('SQLite actual 01300 independent policy, proof and receipt disposition bound to real confirmed facts',async t=>runDispositionSuite(t,await createSQLiteFixture(),createSQLiteFixture));
test('SQLite actual populated 12→13 migration retains D1 fields, original proof and precise old authentication',async t=>runDispositionUpgrade(t,await createSQLiteFixture({throughPurchase:true})));
test('SQLite actual R2 trusted causal clock bounds and stable historical receipts',async t=>runDispositionClockSuite(t,await createSQLiteFixture()));
