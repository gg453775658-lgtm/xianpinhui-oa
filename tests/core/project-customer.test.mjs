import test from 'node:test';
import { createSQLiteFixture } from '../../packages/db/dist/fixture.js';
import { runMasterSuite,runMasterUpgrade } from './project-customer-suite.mjs';

test('SQLite actual project/customer master migration, six-role Web/Mini scoped commands/reads',async t=>runMasterSuite(t,await createSQLiteFixture()));
test('SQLite actual previous-three-migration populated DB upgrade and role session invalidation',async t=>runMasterUpgrade(t,await createSQLiteFixture({throughSession:true})));
