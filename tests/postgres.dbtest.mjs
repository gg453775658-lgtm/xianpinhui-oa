import test from 'node:test';
import { createPostgresFixture } from '../packages/db/dist/fixture.js';
import { runDatabaseSuite } from './db-suite.mjs';
import { runRbacSuite } from './rbac-suite.mjs';
import { runSessionSuite,runSessionUpgrade,runLoginRateHardening } from './core/session-suite.mjs';
import { runMasterSuite,runMasterUpgrade } from './core/project-customer-suite.mjs';

// Required dedicated service: absent or invalid fixture configuration is a failure, never a skip.
test('PostgreSQL actual Prisma migration and same posting invariants',async t=>runDatabaseSuite(t,await createPostgresFixture()));

test('PostgreSQL actual RBAC migration and same live policy/scope invariants',async t=>runRbacSuite(t,await createPostgresFixture()));

test('PostgreSQL actual session migration, same loopback auth/RBAC/revocation',async t=>runSessionSuite(t,await createPostgresFixture()));
test('PostgreSQL actual previous-two-migration populated DB upgrade to core session',async t=>runSessionUpgrade(t,await createPostgresFixture({throughRbac:true})));

test('PostgreSQL actual project/customer master migration, same Web/Mini scoped commands/reads',async t=>runMasterSuite(t,await createPostgresFixture()));
test('PostgreSQL actual previous-three-migration populated DB upgrade and role session invalidation',async t=>runMasterUpgrade(t,await createPostgresFixture({throughSession:true})));

test('PostgreSQL fixed fresh-fixture login rate concurrency hardening',async t=>runLoginRateHardening(t,createPostgresFixture));

import {runSkuSuite,runSkuUpgrade} from './core/sku-unit-suite.mjs';
test('PostgreSQL actual 00500 SKU immutable unit and project master, real scoped Web/Mini and precise conversion',async t=>runSkuSuite(t,await createPostgresFixture()));
test('PostgreSQL actual populated previous-four-migration upgrade to SKU, six-role old sessions revoked',async t=>runSkuUpgrade(t,await createPostgresFixture({throughMaster:true})));
