import { mkdtempSync, realpathSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Client } from 'pg';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { assertNotProduction, assertPgControlUrl, assertMigrationFixtureUrl, TEST_CONFIRM } from './fixture-guard.js';
import { Database, type Dialect } from './connection.js';
import { sql } from './sql.js';

const exec = promisify(execFile);
const cli = join(dirname(createRequire(import.meta.url).resolve('prisma/package.json')), 'build', 'index.js');
const dbRoot = fileURLToPath(new URL('..',import.meta.url));
const MIGRATIONS = ['20261230000100_foundation','20261230000200_rbac'] as const;

export interface Fixture {
  readonly db: Database;
  readonly fork: () => Database;
  readonly migrate: () => Promise<void>;
  readonly close: () => Promise<void>;
}

async function migrateFixture(dialect: Dialect, url: string): Promise<void> {
  const env = { ...process.env, NODE_ENV:'test', XPH_FIXTURE_CONFIRM:TEST_CONFIRM, XPH_FIXTURE_DIALECT:dialect, XPH_FIXTURE_DATABASE_URL:url };
  assertMigrationFixtureUrl(dialect,env);
  const config = join(dbRoot,'prisma',dialect,'prisma.config.ts');
  // Do not pass an external/business URL: config validates the fixture again.
  for (const args of [['validate'],['migrate','deploy']]) {
    await exec(process.execPath,[cli,...args,'--config',config], {cwd:dbRoot,env,timeout:120000,maxBuffer:2*1024*1024});
  }
}

export async function verifyMigrationHistory(db: Database): Promise<void> {
  const expected = MIGRATIONS.map(name=>({name,checksum:createHash('sha256').update(readFileSync(join(dbRoot,'prisma',db.dialect,'migrations',name,'migration.sql'))).digest('hex')}));
  const rows = await db.read(sql`SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name`);
  if (rows.length!==expected.length||rows.some((row,i)=>row.migration_name!==expected[i]?.name||row.checksum!==expected[i]?.checksum||
      row.finished_at==null||row.rolled_back_at!==null)) throw new Error('Unexpected migration history or checksum');
}

export async function createSQLiteFixture(): Promise<Fixture> {
  assertNotProduction(process.env);
  const directory = mkdtempSync(join(realpathSync(tmpdir()),'xph-oa-dbtest-'));
  const filename = join(directory,'fixture.sqlite');
  const url = pathToFileURL(filename).href;
  const close = async () => { rmSync(directory,{recursive:true,force:false}); };
  try {
    await migrateFixture('sqlite',url);
    const setup = new DatabaseSync(filename);
    try { setup.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;'); }
    finally { setup.close(); }
    const db = Database.sqliteFixture(filename);
    await verifyMigrationHistory(db);
    return {db,fork:()=>Database.sqliteFixture(filename),close,migrate:async()=>{await migrateFixture('sqlite',url);await verifyMigrationHistory(db);}};
  } catch(error) { await close(); throw error; }
}

export async function createPostgresFixture(): Promise<Fixture> {
  const controlUrl = assertPgControlUrl(process.env);
  const name = 'xph_oa_test_' + randomUUID().replaceAll('-','');
  const url = new URL(controlUrl);
  url.pathname = '/'+name;
  const control = new Client({connectionString:controlUrl.href,connectionTimeoutMillis:5000});
  await control.connect();
  let created = false;
  // Identifier is generated from a UUID, never supplied by a caller.
  const close = async () => {
    try { if (created) await control.query('DROP DATABASE "'+name+'"'); }
    finally { await control.end(); }
  };
  try {
    await control.query('CREATE DATABASE "'+name+'"');
    created = true;
    await migrateFixture('postgres',url.href);
    const db = Database.postgresFixture(url.href);
    await verifyMigrationHistory(db);
    return {db,fork:()=>Database.postgresFixture(url.href),close,migrate:async()=>{await migrateFixture('postgres',url.href);await verifyMigrationHistory(db);}};
  } catch(error) { await close(); throw error; }
}
