import test from 'node:test';
import {createSQLiteFixture} from '../../../packages/db/dist/fixture.js';
import {signedReturnHttp} from './http-suite.mjs';
test('[示例] signed return uses a genuine receipt, scoped actors, receivable and quarantined original lot',async()=>signedReturnHttp(await createSQLiteFixture()));
