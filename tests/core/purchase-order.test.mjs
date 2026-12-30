import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runPurchaseSuite,runPurchaseUpgrade} from './purchase-order-suite.mjs';
test('SQLite actual 01000 purchase order immutable plan, exact price/tax and independent review',async t=>runPurchaseSuite(t,await createSQLiteFixture()));
test('SQLite real populated 00900 to 01000 purchase migration, historic evidence/ledger and old six-role sessions',async t=>runPurchaseUpgrade(t,await createSQLiteFixture({throughRegister:true}),createSQLiteFixture));
