import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runWarehouseSuite,runWarehouseUpgrade} from './warehouse-master-suite.mjs';

test('SQLite actual 00700 warehouse profiles on original anchors and same-role double scoped picker',async t=>runWarehouseSuite(t,await createSQLiteFixture()));
test('SQLite actual populated 00600 to 00700 upgrade, old scope/parties/SKU/ledger preserved',async t=>runWarehouseUpgrade(t,await createSQLiteFixture({throughParty:true})));
