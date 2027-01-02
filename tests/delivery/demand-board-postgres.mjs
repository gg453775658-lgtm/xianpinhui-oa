// Final-product PostgreSQL equivalence. Explicit fixture with all migrations;
// no fallback to SQLite, no skip if PG is absent, no change to the shared scenario.
import test from 'node:test';
import {createPostgresFixture} from '../../packages/db/dist/fixture.js';
import {runDemandBoard} from './demand-board-suite.mjs';

test('D-B3a [示例] actual PostgreSQL approval, held, dispatch, shared FEFO, no ledger change and scope isolation',
 async t=>runDemandBoard(t,await createPostgresFixture()));
