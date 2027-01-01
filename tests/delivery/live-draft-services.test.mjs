import {test} from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDraftServicesSuite} from './draft-services-suite.mjs';
test('024/025 [示例] actual SQLite role-scoped delivery and text drafts, no posting',async t=>runDraftServicesSuite(t,await createSQLiteFixture()));
