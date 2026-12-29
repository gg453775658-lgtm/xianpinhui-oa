import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runSkuSuite,runSkuUpgrade} from './sku-unit-suite.mjs';

test('SQLite actual 00500 SKU immutable unit and project master, real scoped Web/Mini and precise conversion',async t=>runSkuSuite(t,await createSQLiteFixture({throughSku:true})));
test('SQLite actual populated previous-four-migration upgrade to SKU, six-role old sessions revoked',async t=>runSkuUpgrade(t,await createSQLiteFixture({throughMaster:true})));
