import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDispatches} from './dispatch-suite.mjs';
test('SQLite 01800 formal dispatch and in-transit inventory',async t=>runDispatches(t,await createSQLiteFixture({throughStockReservation:true}),createSQLiteFixture));
