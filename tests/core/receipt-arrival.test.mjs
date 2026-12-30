import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runArrivalSuite,runArrivalUpgrade} from './receipt-arrival-suite.mjs';
test('SQLite actual 01200 physical receipt, independently confirmed facts and nonprice scoped reads',async t=>runArrivalSuite(t,await createSQLiteFixture()));
test('SQLite actual populated 011→012 upgrade, true evidence-reference preservation and scoped session',async t=>runArrivalUpgrade(t,await createSQLiteFixture({throughPurchase:true}),createSQLiteFixture));
