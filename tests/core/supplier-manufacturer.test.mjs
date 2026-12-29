import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runPartySuite,runPartyUpgrade} from './supplier-manufacturer-suite.mjs';

test('SQLite actual 00600 supplier/manufacturer canonical and scoped two-channel procurement choices',async t=>runPartySuite(t,await createSQLiteFixture()));
test('SQLite actual populated 00500 to 00600 upgrade, OWNER-only session invalidation and preserved SKU/ledger',async t=>runPartyUpgrade(t,await createSQLiteFixture({throughSku:true})));
