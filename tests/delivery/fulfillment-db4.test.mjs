import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDeliveryFulfillment} from './fulfillment-db4-suite.mjs';
test('SQLite [示例] 02900 人工拣配、原实际出库与内部路线、真实签拒返仓',async t=>runDeliveryFulfillment(t,await createSQLiteFixture({throughIntakeSource:true})));
