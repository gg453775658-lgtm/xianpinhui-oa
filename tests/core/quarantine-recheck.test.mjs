import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runRechecks} from './quarantine-recheck-suite.mjs';
test('SQLite 02600 [示例] 真实隔离实物、三类来源、多轮独立复核、账与资产不变',async t=>runRechecks(t,await createSQLiteFixture({throughSmartIntake:true})));
