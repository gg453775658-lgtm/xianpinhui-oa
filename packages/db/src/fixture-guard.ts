import { fileURLToPath } from 'node:url';
import { basename, dirname, resolve } from 'node:path';
import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { Dialect } from './connection.js';

export const TEST_CONFIRM = 'ISOLATED_TEST_ONLY';
const fixtureName = /^xph_oa_test_[a-f0-9]{32}$/;

export function assertNotProduction(env: Readonly<Record<string,string|undefined>>): void {
  if (env.NODE_ENV?.toLowerCase() === 'production') throw new Error('Production fixture access forbidden');
}

function localPg(url: string, testDatabase: boolean): URL {
  const parsed = new URL(url);
  if (!['postgresql:','postgres:'].includes(parsed.protocol) ||
      parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.search || parsed.hash ||
      parsed.username !== 'postgres' || parsed.password ||
      (testDatabase ? !fixtureName.test(parsed.pathname.slice(1)) : parsed.pathname !== '/xph_oa_ci')) {
    throw new Error('PostgreSQL fixture URL must target a dedicated loopback test service and database');
  }
  return parsed;
}

export function assertPgControlUrl(env: Readonly<Record<string,string|undefined>>): URL {
  assertNotProduction(env);
  if (env.XPH_ALLOW_PG_FIXTURE !== TEST_CONFIRM || !env.XPH_PG_FIXTURE_URL) {
    throw new Error('PostgreSQL integration requires explicit disposable CI fixture; do not use a business database');
  }
  return localPg(env.XPH_PG_FIXTURE_URL,false);
}

export function assertMigrationFixtureUrl(dialect: Dialect, env: Readonly<Record<string,string|undefined>>): string {
  assertNotProduction(env);
  const value = env.XPH_FIXTURE_DATABASE_URL;
  if (env.NODE_ENV !== 'test' || env.XPH_FIXTURE_CONFIRM !== TEST_CONFIRM || env.XPH_FIXTURE_DIALECT !== dialect || !value) {
    throw new Error('Explicit isolated test migration context required');
  }
  if (dialect === 'postgres') { localPg(value,true); return value; }
  const url = new URL(value);
  if (url.protocol !== 'file:' || url.host || url.search || url.hash) throw new Error('Expected isolated SQLite file URL');
  const filename = fileURLToPath(url);
  const parent = dirname(filename);
  if (basename(filename) !== 'fixture.sqlite' || !/^xph-oa-dbtest-[A-Za-z0-9]+$/.test(basename(parent)) ||
      dirname(parent) !== realpathSync(tmpdir()) ||
      realpathSync(parent) !== resolve(parent) ||
      (existsSync(filename) && (lstatSync(filename).isSymbolicLink() || !lstatSync(filename).isFile()))) {
    throw new Error('SQLite migration requires a newly created disposable fixture directory');
  }
  return value;
}
