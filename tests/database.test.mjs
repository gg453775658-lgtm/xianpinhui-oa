import test from 'node:test';
import assert from 'node:assert/strict';
import { createSQLiteFixture } from '../packages/db/dist/fixture.js';
import { assertMigrationFixtureUrl, assertPgControlUrl, TEST_CONFIRM } from '../packages/db/dist/fixture-guard.js';
import { runDatabaseSuite } from './db-suite.mjs';

test('fixture gates reject production, arbitrary paths, nonloopback and business PG URLs without opening them',()=>{
  assert.throws(()=>assertMigrationFixtureUrl('sqlite',{NODE_ENV:'production'}),/Production/);
  assert.throws(()=>assertMigrationFixtureUrl('sqlite',{NODE_ENV:'test',XPH_FIXTURE_CONFIRM:TEST_CONFIRM,XPH_FIXTURE_DIALECT:'sqlite',XPH_FIXTURE_DATABASE_URL:'file:///tmp/production.sqlite'}),/fixture directory/);
  for(const url of ['postgresql://postgres@192.0.2.1:5432/xph_oa_ci','postgresql://postgres@127.0.0.1:5432/business','postgresql://postgres@127.0.0.1:5432/xph_oa_ci?sslmode=disable']) {
    assert.throws(()=>assertPgControlUrl({XPH_ALLOW_PG_FIXTURE:TEST_CONFIRM,XPH_PG_FIXTURE_URL:url}),/dedicated loopback/);
  }
  assert.throws(()=>assertPgControlUrl({}),/explicit disposable/);
});

test('SQLite actual Prisma migration and posting invariants',async t=>runDatabaseSuite(t,await createSQLiteFixture()));
