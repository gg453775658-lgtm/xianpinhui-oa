import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runRejectedReturns} from './rejected-return-suite.mjs';
test('SQLite 02000 actual refusal, return and quarantine',async t=>runRejectedReturns(t,await createSQLiteFixture({throughDeliverySignature:true}),createSQLiteFixture));
import {runReturnPressure,runReturnExtremes} from './rejected-return-pressure.mjs';
test('SQLite 02000 real wide return and more than 200 source pages',async t=>runReturnPressure(t,await createSQLiteFixture()));
test('SQLite 02000 actual int64 return cost',async t=>runReturnExtremes(t,await createSQLiteFixture()));
