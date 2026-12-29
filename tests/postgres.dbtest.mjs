import test from 'node:test';
import { createPostgresFixture } from '../packages/db/dist/fixture.js';
import { runDatabaseSuite } from './db-suite.mjs';
import { runRbacSuite } from './rbac-suite.mjs';
import { runSessionSuite,runSessionUpgrade } from './core/session-suite.mjs';

// Required dedicated service: absent or invalid fixture configuration is a failure, never a skip.
test('PostgreSQL actual Prisma migration and same posting invariants',async t=>runDatabaseSuite(t,await createPostgresFixture()));

test('PostgreSQL actual RBAC migration and same live policy/scope invariants',async t=>runRbacSuite(t,await createPostgresFixture()));

test('PostgreSQL actual session migration, same loopback auth/RBAC/revocation',async t=>runSessionSuite(t,await createPostgresFixture()));
test('PostgreSQL actual previous-two-migration populated DB upgrade to core session',async t=>runSessionUpgrade(t,await createPostgresFixture({throughRbac:true})));
