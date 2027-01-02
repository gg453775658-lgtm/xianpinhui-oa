import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runInventoryCounts} from './inventory-count-suite.mjs';
test('SQLite 02700 [示例] 仓内两人盲盘、逐层差异与水位，不改库存/成本/账',async t=>runInventoryCounts(t,await createSQLiteFixture({throughQuarantineRecheck:true})));
