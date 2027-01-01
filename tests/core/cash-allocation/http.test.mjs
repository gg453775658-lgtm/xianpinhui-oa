import {test} from 'node:test';
import {createSQLiteFixture} from '../../../packages/db/dist/fixture.js';
import {cashHttp} from './http-suite.mjs';
test('[示例] SQLite022 real internal cash registration/partial and reversal approvals/actual journal',async t=>cashHttp(t,await createSQLiteFixture()));
