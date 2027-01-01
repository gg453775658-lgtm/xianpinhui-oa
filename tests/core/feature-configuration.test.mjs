import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runFeatureSuite,runFeatureUpgrade} from './feature-configuration-suite.mjs';
test('SQLite actual 01100 disabled-only feature catalogue and independent current OWNER approvals',async t=>runFeatureSuite(t,await createSQLiteFixture({throughInvoiceMatching:true}),createSQLiteFixture));
test('SQLite actual populated 01000 to 01100 migration, precise OWNER session revocation and evidence recovery',async t=>runFeatureUpgrade(t,await createSQLiteFixture({throughPurchase:true}),createSQLiteFixture));
