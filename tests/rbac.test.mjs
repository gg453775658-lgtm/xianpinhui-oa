import test from 'node:test';
import { createSQLiteFixture } from '../packages/db/dist/fixture.js';
import { runRbacSuite } from './rbac-suite.mjs';

test('SQLite actual RBAC migration and live policy/scope invariants',async t=>runRbacSuite(t,await createSQLiteFixture()));
