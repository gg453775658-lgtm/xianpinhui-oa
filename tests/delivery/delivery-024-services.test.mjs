import {test} from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDraftServicesSuite} from './draft-services-024-suite.mjs';
test('024 [示例] actual SQLite role-scoped delivery draft, no posting',async t=>runDraftServicesSuite(t,await createSQLiteFixture({throughDeliveryDraft:true})));
