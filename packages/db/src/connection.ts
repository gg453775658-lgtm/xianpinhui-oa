import { DatabaseSync } from 'node:sqlite';
import { Client } from 'pg';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { lstatSync,realpathSync } from 'node:fs';
import { assertMigrationFixtureUrl, assertNotProduction, TEST_CONFIRM } from './fixture-guard.js';
import type { SqlStatement } from './sql.js';

export type Dialect = 'sqlite' | 'postgres';
export interface Transaction {
  readonly dialect: Dialect;
  execute(statement: SqlStatement): Promise<void>;
  query(statement: SqlStatement): Promise<ReadonlyArray<Record<string, unknown>>>;
}
type TransactionPurpose = 'ordinary' | 'login-rate';
interface Connection extends Transaction {
  begin(purpose: TransactionPurpose): Promise<void>;
  lockLoginRate(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}

function errorField(error: unknown, field: string): unknown {
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as Record<string, unknown>)[field];
}
export function isUniqueViolation(error: unknown): boolean {
  const number = errorField(error, 'errcode');
  return errorField(error, 'code') === '23505' || number === 2067 || number === 1555;
}
function retryable(error: unknown): boolean {
  const code = errorField(error, 'code');
  const number = errorField(error, 'errcode');
  return code === '40001' || code === '40P01' || (typeof number === 'number' && (number & 255) === 5);
}

async function openSqlite(filename: string): Promise<Connection> {
  const db = new DatabaseSync(filename, { readOnly: false });
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON; PRAGMA busy_timeout=100;');
    if (db.prepare('PRAGMA foreign_keys').get()?.foreign_keys !== 1 ||
        db.prepare('PRAGMA recursive_triggers').get()?.recursive_triggers !== 1 ||
        db.prepare('PRAGMA journal_mode').get()?.journal_mode !== 'wal') {
      throw new Error('SQLite fixture requires foreign_keys, recursive_triggers and WAL');
    }
    return {
      dialect: 'sqlite',
      async execute(statement) { db.prepare(statement.sqlite).run(...statement.values); },
      async query(statement) {
        const prepared = db.prepare(statement.sqlite);
        prepared.setReadBigInts(true);
        return prepared.all(...statement.values);
      },
      async begin() { db.exec('BEGIN IMMEDIATE'); },
      async lockLoginRate() { /* BEGIN IMMEDIATE already owns the SQLite write lock. */ },
      async commit() { db.exec('COMMIT'); },
      async rollback() { db.exec('ROLLBACK'); },
      async close() { db.close(); },
    };
  } catch (error) { db.close(); throw error; }
}
async function openPostgres(connectionString: string): Promise<Connection> {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  await client.connect();
  return {
    dialect: 'postgres',
    async execute(statement) { await client.query(statement.postgres, [...statement.values]); },
    async query(statement) {
      const result = await client.query<Record<string, unknown>>(statement.postgres, [...statement.values]);
      return result.rows;
    },
    async begin(purpose) {
      await client.query(purpose === 'login-rate' ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN ISOLATION LEVEL SERIALIZABLE');
    },
    async lockLoginRate() {
      // Fixed internal lock namespace, scoped to this database and transaction; never caller-derived.
      // Bound waits on both the advisory lock and subsequent row operations. Rollback releases it.
      await client.query("SET LOCAL lock_timeout = '5s'");
      await client.query('SELECT pg_advisory_xact_lock(1481656396, 1)');
    },
    async commit() { await client.query('COMMIT'); },
    async rollback() { await client.query('ROLLBACK'); },
    async close() { await client.end(); },
  };
}

const fixtureConstructorKey=Symbol("isolated fixture database");
const fixtureInstances=new WeakSet<Database>();
// Private, real fixture datasource registration. Neither the source key nor cohort is exported.
interface FixtureCohort {readonly sources:readonly string[];primary:Database|undefined;active:boolean}
const fixtureCohorts=new WeakMap<Database,FixtureCohort>();
const registeredSources=new Map<string,FixtureCohort>();
function newCohort(sources:readonly string[]):FixtureCohort{
  if(sources.some(source=>registeredSources.has(source)))throw new Error('Fixture database already registered');
  return {sources:Object.freeze([...sources]),primary:undefined,active:true};
}
function registerPrimary(cohort:FixtureCohort,db:Database):Database{
  cohort.primary=db;for(const source of cohort.sources)registeredSources.set(source,cohort);return db;
}
export function isFixturePrimary(db:unknown):db is Database{
  if(!isFixtureDatabase(db))return false;
  const c=fixtureCohorts.get(db);return Boolean(c?.active&&c.primary===db);
}
/** Internal comparison only; cannot reveal datasource, identity key or confer an authorization. */
export function sameLiveFixtureDatabase(a:unknown,b:unknown):boolean{
  if(!isFixtureDatabase(a)||!isFixtureDatabase(b))return false;
  const c=fixtureCohorts.get(a);return Boolean(c?.active&&c===fixtureCohorts.get(b));
}
/** Fixture factory retires its primary after its own database cleanup; failed cleanup is not reusable. */
export function retireFixtureDatabase(db:Database,removed:boolean):void{
  if(!isFixturePrimary(db))throw new Error('Only active fixture primary may retire its database');
  const c=fixtureCohorts.get(db)!;c.active=false;
  if(removed)for(const source of c.sources)if(registeredSources.get(source)===c)registeredSources.delete(source);
}
export function isFixtureDatabase(value:unknown):value is Database {
  return typeof value==='object'&&value!==null&&fixtureInstances.has(value as Database);
}

export class Database {
  readonly dialect: Dialect;
  readonly #open: () => Promise<Connection>;
  #tail: Promise<void> = Promise.resolve();

  /** Internal adapter; only the fixture factory constructs these in OA-010B. */
  private constructor(key:symbol,dialect: Dialect, open: () => Promise<Connection>,cohort:FixtureCohort) {
    if(key!==fixtureConstructorKey) throw new Error("Database requires isolated fixture construction");
    fixtureInstances.add(this);fixtureCohorts.set(this,cohort);
    this.dialect = dialect;
    this.#open = open;
  }

  static sqliteFixture(filename: string): Database {
    assertNotProduction(process.env);
    assertMigrationFixtureUrl('sqlite',{NODE_ENV:'test',XPH_FIXTURE_CONFIRM:TEST_CONFIRM,XPH_FIXTURE_DIALECT:'sqlite',XPH_FIXTURE_DATABASE_URL:pathToFileURL(filename).href});
    const st=lstatSync(filename,{bigint:true});
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n)throw new Error('Single-link isolated database required');
    const cohort=newCohort(['sqlite-path:'+realpathSync(filename),'sqlite-inode:'+st.dev+':'+st.ino]);
    return registerPrimary(cohort,new Database(fixtureConstructorKey,'sqlite', () => openSqlite(filename),cohort));
  }
  static postgresFixture(url: string): Database {
    assertNotProduction(process.env);
    if (process.env.XPH_ALLOW_PG_FIXTURE !== TEST_CONFIRM) throw new Error('Explicit PG fixture required');
    assertMigrationFixtureUrl('postgres',{NODE_ENV:'test',XPH_FIXTURE_CONFIRM:TEST_CONFIRM,XPH_FIXTURE_DIALECT:'postgres',XPH_FIXTURE_DATABASE_URL:url});
    const target=new URL(url),source='postgres:'+target.port+target.pathname,cohort=newCohort([source]);
    return registerPrimary(cohort,new Database(fixtureConstructorKey,'postgres', () => openPostgres(url),cohort));
  }

  /** A real same-database handle only; no caller path/DSN or arbitrary cohort. */
  forkFixture():Database {
    if(!isFixturePrimary(this))throw new Error('Only active fixture primary may fork');
    return new Database(fixtureConstructorKey,this.dialect,this.#open,fixtureCohorts.get(this)!);
  }

  async read(statement: SqlStatement): Promise<ReadonlyArray<Record<string, unknown>>> {
    const connection = await this.#open();
    try { return await connection.query(statement); }
    finally { await connection.close(); }
  }

  async transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.#transaction(work, 'ordinary');
  }

  /** Only the first, short login quota + credential-snapshot preflight uses this path.
   * No caller-configurable isolation or lock key. All business and session issuance
   * still use transaction(), including final credential/version checks.
   */
  async loginRateTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.#transaction(work, 'login-rate');
  }

  async #transaction<T>(work: (tx: Transaction) => Promise<T>, purpose: TransactionPurpose): Promise<T> {
    // Avoid blocking the JS event loop on another synchronous SQLite connection
    // owned by this handle; independent processes still serialize via the DB.
    if (this.dialect === 'sqlite') {
      const pending = this.#tail.then(() => this.#attempt(work, purpose));
      this.#tail = pending.then(() => undefined, () => undefined);
      return pending;
    }
    return this.#attempt(work, purpose);
  }

  async #attempt<T>(work: (tx: Transaction) => Promise<T>, purpose: TransactionPurpose): Promise<T> {
    for (let attempt=0; attempt<5; attempt++) {
      let connection: Connection | undefined;
      let begun = false;
      try {
        connection = await this.#open();
        await connection.begin(purpose);
        begun = true;
        if (purpose === 'login-rate') await connection.lockLoginRate();
        const result = await work(connection);
        await connection.commit();
        begun = false;
        return result;
      } catch (error) {
        if (connection && begun) {
          try { await connection.rollback(); }
          catch { throw error; }
        }
        if (!retryable(error) || attempt === 4) throw error;
      } finally {
        if (connection) await connection.close();
      }
      await wait(20 * (attempt + 1));
    }
    throw new Error('Transaction retry limit reached');
  }
}

export function fieldBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'string' && /^-?[0-9]+$/.test(value)) return BigInt(value);
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new TypeError('Unexpected integer storage value');
}
