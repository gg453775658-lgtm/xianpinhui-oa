import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runSupplierReceiptPerformance} from './supplier-receipt-performance-suite.mjs';
test('SQLite [示例] supplier receipt facts: date denominator, independent disposition, scope and immutable history',async t=>runSupplierReceiptPerformance(t,await createSQLiteFixture()));
