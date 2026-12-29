import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runRegisterSuite,runRegisterUpgrade} from './evidence-register-suite.mjs';
test('SQLite actual 00900 evidence register, independent review and verified version-bound original',async t=>runRegisterSuite(t,await createSQLiteFixture(),createSQLiteFixture));
test('SQLite populated 00800 to 00900 preservation and true 8/9 attachment manifest recovery',async t=>runRegisterUpgrade(t,await createSQLiteFixture({throughEvidence:true}),createSQLiteFixture));
