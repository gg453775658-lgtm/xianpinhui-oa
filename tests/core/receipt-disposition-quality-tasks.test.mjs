import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runQualityTasks} from './receipt-disposition-quality-tasks-suite.mjs';
test('[示例] SQLite actual ADMIN quality task discovery and original independent review',async()=>runQualityTasks(await createSQLiteFixture()));
