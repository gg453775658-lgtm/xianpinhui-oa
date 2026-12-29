import test from 'node:test';
import { createSQLiteFixture } from '../../packages/db/dist/fixture.js';
import { runSessionSuite,runSessionUpgrade,runLoginRateHardening } from './session-suite.mjs';

test('SQLite actual session migration, real loopback auth, RBAC, audit and revocation',async t=>runSessionSuite(t,await createSQLiteFixture()));
test('SQLite actual previous-two-migration populated DB upgrade to core session',async t=>runSessionUpgrade(t,await createSQLiteFixture({throughRbac:true})));

test('SQLite fixed fresh-fixture login rate concurrency hardening',async t=>runLoginRateHardening(t,createSQLiteFixture));
