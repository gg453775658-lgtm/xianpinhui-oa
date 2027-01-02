import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runDemandBoard} from './demand-board-suite.mjs';
test('D-B3a [示例] actual SQLite approval, held, dispatch, shared FEFO, no ledger change and scope isolation',async t=>runDemandBoard(t,await createSQLiteFixture()));
