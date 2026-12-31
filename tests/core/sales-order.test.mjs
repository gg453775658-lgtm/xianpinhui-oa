import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runSalesSuite} from './sales-order-suite.mjs';
test('SQLite 016 manual sales source, independent approvals and zero fulfillment/financial side effects',async t=>runSalesSuite(t,await createSQLiteFixture()));
