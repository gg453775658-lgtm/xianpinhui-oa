import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runReservations} from './reservation-suite.mjs';
test('SQLite 01700 real customer policy, reservations, explicit terminal, nonempty upgrade and conservation',async t=>runReservations(t,await createSQLiteFixture({throughManualSalesOrder:true}),createSQLiteFixture));
