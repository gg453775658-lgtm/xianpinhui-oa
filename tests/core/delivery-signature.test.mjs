import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runSignatures} from './signature-suite.mjs';
import {runSignatureExtremes} from './signature-extremes.mjs';
test('SQLite 01900 actual independent signature and receivable',async t=>runSignatures(t,await createSQLiteFixture({throughStockDispatch:true}),createSQLiteFixture));
test('SQLite 01900 actual signed-int64 sale/transit boundaries',async t=>runSignatureExtremes(t,await createSQLiteFixture()));
