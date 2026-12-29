import test from 'node:test';
import { createPostgresFixture } from '../packages/db/dist/fixture.js';
import { runDatabaseSuite } from './db-suite.mjs';

// Required dedicated service: absent or invalid fixture configuration is a failure, never a skip.
test('PostgreSQL actual Prisma migration and same posting invariants',async t=>runDatabaseSuite(t,await createPostgresFixture()));
