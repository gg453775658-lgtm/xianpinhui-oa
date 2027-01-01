import test from 'node:test';
import {createSQLiteFixture} from '../../../packages/db/dist/fixture.js';
import {runInvoiceReconciliation} from './http-suite.mjs';
test('SQLite 02300 actual independent paper registration, cash-independent invoice matching, red invoice and project ledger',async t=>runInvoiceReconciliation(t,await createSQLiteFixture()));
