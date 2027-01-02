import { mkdtempSync, realpathSync, rmSync, readFileSync, mkdirSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { DatabaseSync,backup } from 'node:sqlite';
import { Client } from 'pg';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { assertNotProduction, assertPgControlUrl, assertMigrationFixtureUrl, TEST_CONFIRM } from './fixture-guard.js';
import { Database,isFixturePrimary,retireFixtureDatabase,type Dialect } from './connection.js';
import { sql } from './sql.js';
import { EvidenceFixtureStore,EvidenceError,bindEvidenceFixture } from './core/evidence-storage.js';

const exec = promisify(execFile);
const localRequire=createRequire(import.meta.url);
const cli = join(dirname(localRequire.resolve('prisma/package.json')), 'build', 'index.js');
const dbRoot = fileURLToPath(new URL('..',import.meta.url));
const MIGRATIONS = ['20261230000100_foundation','20261230000200_rbac','20261230000300_core_session','20261230000400_core_project_customer','20261230000500_core_sku_unit','20261230000600_core_supplier_manufacturer','20261230000700_core_warehouse_master','20261230000800_core_evidence_attachment','20261230000900_core_evidence_register_review','20261230001000_core_purchase_order','20261230001100_core_feature_configuration','20261230001200_core_receipt_arrival','20261230001300_core_receipt_disposition','20261230001400_core_goods_receipt_posting','20261230001500_core_customer_grade','20261230001600_core_manual_sales_order','20261230001700_core_stock_reservation','20261230001800_core_stock_dispatch_transit','20261230001900_core_delivery_signature_receivable','20261230002000_core_delivery_reject_return_quarantine','20261230002100_core_signed_return_and_red_correction','20261230002200_core_cash_registration_allocation','20261230002300_core_invoice_matching_project_ledger','20261230002400_delivery_price_and_order_draft','20261230002500_smart_text_intake','20261230002600_core_quarantine_recheck','20261230002700_core_inventory_count','20261230002800_intake_source_and_confirmed_drafts','20261230002900_delivery_picking_internal_trips'] as const;
const RBAC_MIGRATIONS=MIGRATIONS.slice(0,2);
const SESSION_MIGRATIONS=MIGRATIONS.slice(0,3);
const MASTER_MIGRATIONS=MIGRATIONS.slice(0,4);
const SKU_MIGRATIONS=MIGRATIONS.slice(0,5);
const PARTY_MIGRATIONS=MIGRATIONS.slice(0,6);
const WAREHOUSE_MIGRATIONS=MIGRATIONS.slice(0,7);
const EVIDENCE_MIGRATIONS=MIGRATIONS.slice(0,8);
const REGISTER_MIGRATIONS=MIGRATIONS.slice(0,9);
const PURCHASE_MIGRATIONS=MIGRATIONS.slice(0,10);
const FEATURE_CONFIGURATION_MIGRATIONS=MIGRATIONS.slice(0,11);
const RECEIPT_ARRIVAL_MIGRATIONS=MIGRATIONS.slice(0,12);
const RECEIPT_DISPOSITION_MIGRATIONS=MIGRATIONS.slice(0,13);
const GOODS_RECEIPT_POSTING_MIGRATIONS=MIGRATIONS.slice(0,14);
// A fixture opened at 00300 retains the original 00300→00400 default upgrade target.
// Keep prior throughMaster at 00400→00500 and throughSku at 00500→00600; new throughParty upgrades 00600→00700.
export interface FixtureOptions { readonly throughRbac?:boolean; readonly throughSession?:boolean; readonly throughMaster?:boolean; readonly throughSku?:boolean; readonly throughParty?:boolean; readonly throughWarehouse?:boolean; readonly throughEvidence?:boolean; readonly throughRegister?:boolean; readonly throughPurchase?:boolean; readonly throughFeatureConfiguration?:boolean; readonly throughReceiptArrival?:boolean; readonly throughReceiptDisposition?:boolean; readonly throughGoodsReceiptPosting?:boolean; readonly throughGrade?:boolean; readonly throughManualSalesOrder?:boolean; readonly throughStockReservation?:boolean; readonly throughStockDispatch?:boolean; readonly throughDeliverySignature?:boolean; readonly throughRejectedReturn?:boolean; readonly throughSignedReturn?:boolean; readonly throughCashAllocation?:boolean; readonly throughInvoiceMatching?:boolean; readonly throughDeliveryDraft?:boolean; readonly throughSmartIntake?:boolean; readonly throughQuarantineRecheck?:boolean; readonly throughInventoryCount?:boolean; readonly throughIntakeSource?:boolean }
function migrationPrefix(options:FixtureOptions):readonly string[] {
  if([options.throughRbac,options.throughSession,options.throughMaster,options.throughSku,options.throughParty,options.throughWarehouse,options.throughEvidence,options.throughRegister,options.throughPurchase,options.throughFeatureConfiguration,options.throughReceiptArrival,options.throughReceiptDisposition,options.throughGoodsReceiptPosting,options.throughGrade,options.throughManualSalesOrder,options.throughStockReservation,options.throughStockDispatch,options.throughDeliverySignature,options.throughRejectedReturn,options.throughSignedReturn,options.throughCashAllocation,options.throughInvoiceMatching,options.throughDeliveryDraft,options.throughSmartIntake,options.throughQuarantineRecheck,options.throughInventoryCount,options.throughIntakeSource].filter(Boolean).length>1) throw new Error('Ambiguous migration prefix');
  return options.throughRbac?RBAC_MIGRATIONS:options.throughSession?SESSION_MIGRATIONS:options.throughMaster?MASTER_MIGRATIONS:options.throughSku?SKU_MIGRATIONS:options.throughParty?PARTY_MIGRATIONS:options.throughWarehouse?WAREHOUSE_MIGRATIONS:options.throughEvidence?EVIDENCE_MIGRATIONS:options.throughRegister?REGISTER_MIGRATIONS:options.throughPurchase?PURCHASE_MIGRATIONS:options.throughFeatureConfiguration?FEATURE_CONFIGURATION_MIGRATIONS:options.throughReceiptArrival?RECEIPT_ARRIVAL_MIGRATIONS:options.throughReceiptDisposition?RECEIPT_DISPOSITION_MIGRATIONS:options.throughGoodsReceiptPosting?GOODS_RECEIPT_POSTING_MIGRATIONS:options.throughGrade?MIGRATIONS.slice(0,15):options.throughManualSalesOrder?MIGRATIONS.slice(0,16):options.throughStockReservation?MIGRATIONS.slice(0,17):options.throughStockDispatch?MIGRATIONS.slice(0,18):options.throughDeliverySignature?MIGRATIONS.slice(0,19):options.throughRejectedReturn?MIGRATIONS.slice(0,20):options.throughSignedReturn?MIGRATIONS.slice(0,21):options.throughCashAllocation?MIGRATIONS.slice(0,22):options.throughInvoiceMatching?MIGRATIONS.slice(0,23):options.throughDeliveryDraft?MIGRATIONS.slice(0,24):options.throughSmartIntake?MIGRATIONS.slice(0,25):options.throughQuarantineRecheck?MIGRATIONS.slice(0,26):options.throughInventoryCount?MIGRATIONS.slice(0,27):options.throughIntakeSource?MIGRATIONS.slice(0,28):MIGRATIONS;
}

export interface Fixture {
  readonly db: Database;
  readonly evidenceStore: EvidenceFixtureStore;
  readonly fork: () => Database;
  /** Offline test DB state only, never production, user paths or attachment bytes. */
  readonly cloneDatabaseForDispatchRestore: (confirm:string) => Promise<Fixture>;
  readonly migrate: (options?:FixtureOptions) => Promise<void>;
  readonly close: () => Promise<void>;
}

async function migrateFixture(dialect: Dialect, url: string,options:FixtureOptions={}): Promise<void> {
  const env = { ...process.env, NODE_ENV:'test', XPH_FIXTURE_CONFIRM:TEST_CONFIRM, XPH_FIXTURE_DIALECT:dialect, XPH_FIXTURE_DATABASE_URL:url };
  assertMigrationFixtureUrl(dialect,env);
  let config = join(dbRoot,'prisma',dialect,'prisma.config.ts');
  let prefix:string|undefined;
  try {
    const selected=migrationPrefix(options);
    if(selected.length!==MIGRATIONS.length) {
      // Independently apply the selected exact previously merged SQL migration prefix using Prisma.
      // Work in a private temporary directory; do NOT remove or rename repository migrations.
      prefix=mkdtempSync(join(realpathSync(tmpdir()),'xph-oa-prefix-'));
      const migrations=join(prefix,'migrations');
      mkdirSync(migrations);
      for(const name of selected) cpSync(join(dbRoot,'prisma',dialect,'migrations',name),join(migrations,name),{recursive:true});
      cpSync(join(dbRoot,'prisma',dialect,'migrations','migration_lock.toml'),join(migrations,'migration_lock.toml'));
      config=join(prefix,'prisma.config.ts');
      writeFileSync(config,
        'import {defineConfig} from '+JSON.stringify(localRequire.resolve('prisma/config'))+';\n'+
        'import {assertMigrationFixtureUrl} from '+JSON.stringify(join(dbRoot,'dist','fixture-guard.js'))+';\n'+
        'export default defineConfig({schema:'+JSON.stringify(join(dbRoot,'prisma',dialect,'schema.prisma'))+
        ',migrations:{path:'+JSON.stringify(migrations)+'},datasource:{url:assertMigrationFixtureUrl('+JSON.stringify(dialect)+',process.env)}});\n');
    }
    for (const args of [['validate'],['migrate','deploy']]) {
      await exec(process.execPath,[cli,...args,'--config',config], {cwd:dbRoot,env,timeout:120000,maxBuffer:2*1024*1024});
    }
  } finally { if(prefix) rmSync(prefix,{recursive:true,force:false}); }
}

export async function verifyMigrationHistory(db: Database,options:FixtureOptions={}): Promise<void> {
  const expected = migrationPrefix(options).map(name=>({name,checksum:createHash('sha256').update(readFileSync(join(dbRoot,'prisma',db.dialect,'migrations',name,'migration.sql'))).digest('hex')}));
  const rows = await db.read(sql`SELECT migration_name,checksum,finished_at,rolled_back_at FROM _prisma_migrations ORDER BY migration_name`);
  if (rows.length!==expected.length||rows.some((row,i)=>row.migration_name!==expected[i]?.name||row.checksum!==expected[i]?.checksum||
      row.finished_at==null||row.rolled_back_at!==null)) throw new Error('Unexpected migration history or checksum');
}

export const createSQLiteFixture=(options:FixtureOptions={}):Promise<Fixture>=>sqliteFixture(options);
async function sqliteFixture(options:FixtureOptions,cloneFrom?:string): Promise<Fixture> {
  assertNotProduction(process.env);
  const directory = mkdtempSync(join(realpathSync(tmpdir()),'xph-oa-dbtest-'));
  const filename = join(directory,'fixture.sqlite');
  const url = pathToFileURL(filename).href;
  let evidenceStore:EvidenceFixtureStore|undefined,mainDb:Database|undefined;
  const close = async () => {
    let storageError:unknown;
    try{evidenceStore?.close();}
    catch(error){if(error instanceof EvidenceError&&error.statusCode===409)throw error;storageError=error;}
    let removed=false;
    try{rmSync(directory,{recursive:true,force:false});removed=true;}
    finally{if(mainDb)retireFixtureDatabase(mainDb,removed);}
    if(storageError)throw storageError;
  };
  try {
    if(cloneFrom===undefined)await migrateFixture('sqlite',url,options);
    else {
      for(const path of [cloneFrom,filename])assertMigrationFixtureUrl('sqlite',{NODE_ENV:'test',XPH_FIXTURE_CONFIRM:TEST_CONFIRM,XPH_FIXTURE_DIALECT:'sqlite',XPH_FIXTURE_DATABASE_URL:pathToFileURL(path).href});
      const original=new DatabaseSync(cloneFrom,{readOnly:true});try{await backup(original,filename);}finally{original.close();}
    }
    const setup = new DatabaseSync(filename);
    try { setup.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;'); }
    finally { setup.close(); }
    const db=mainDb=Database.sqliteFixture(filename),store=evidenceStore=EvidenceFixtureStore.isolated(db);
    const fork=()=>{const handle=db.forkFixture();bindEvidenceFixture(handle,store);return handle;};
    await verifyMigrationHistory(db,options);
    const cloneDatabaseForDispatchRestore=async(confirm:string)=>{
      assertNotProduction(process.env);if(confirm!==TEST_CONFIRM||!isFixturePrimary(db))throw Error('Offline isolated current source required');
      return store.withOffline(async()=>{const options=await dispatchRestorePrefix(db);return sqliteFixture(options,filename);});
    };
    return {db,evidenceStore:store,fork,close,cloneDatabaseForDispatchRestore,migrate:async(next=options.throughSession?{throughMaster:true}:options.throughMaster?{throughSku:true}:options.throughSku?{throughParty:true}:options.throughParty?{throughWarehouse:true}:options.throughWarehouse?{throughEvidence:true}:options.throughEvidence?{throughRegister:true}:options.throughRegister?{throughPurchase:true}:options.throughPurchase?{throughFeatureConfiguration:true}:options.throughFeatureConfiguration?{throughReceiptArrival:true}:options.throughReceiptArrival?{throughReceiptDisposition:true}:options.throughReceiptDisposition?{throughGoodsReceiptPosting:true}:options.throughGoodsReceiptPosting?{throughGrade:true}:options.throughGrade?{throughManualSalesOrder:true}:options.throughManualSalesOrder?{throughStockReservation:true}:options.throughStockReservation?{throughStockDispatch:true}:options.throughStockDispatch?{throughDeliverySignature:true}:options.throughDeliverySignature?{throughRejectedReturn:true}:options.throughRejectedReturn?{throughSignedReturn:true}:options.throughSignedReturn?{throughCashAllocation:true}:options.throughCashAllocation?{throughInvoiceMatching:true}:options.throughInvoiceMatching?{throughDeliveryDraft:true}:options.throughDeliveryDraft?{throughSmartIntake:true}:options.throughSmartIntake?{throughQuarantineRecheck:true}:options.throughQuarantineRecheck?{throughInventoryCount:true}:options.throughInventoryCount?{throughIntakeSource:true}:{})=>{await migrateFixture('sqlite',url,next);await verifyMigrationHistory(db,next);}};
  } catch(error) { await close(); throw error; }
}

// The quiescent isolated fixture clone accepts only the exact supported 18 through 25 prefixes.
async function dispatchRestorePrefix(db:Database):Promise<FixtureOptions>{
 const [row]=await db.read(sql`SELECT COUNT(*) AS n FROM _prisma_migrations`);
 const count=Number(row?.n),options=count===18?{throughStockDispatch:true}:count===19?{throughDeliverySignature:true}:count===20?{throughRejectedReturn:true}:count===21?{throughSignedReturn:true}:count===22?{throughCashAllocation:true}:count===23?{throughInvoiceMatching:true}:count===24?{throughDeliveryDraft:true}:count===25?{throughSmartIntake:true}:count===26?{throughQuarantineRecheck:true}:count===27?{throughInventoryCount:true}:count===28?{throughIntakeSource:true}:{};if(count!==18&&count!==19&&count!==20&&count!==21&&count!==22&&count!==23&&count!==24&&count!==25&&count!==26&&count!==27&&count!==28&&count!==29)throw Error('Unsupported source snapshot');
 await verifyMigrationHistory(db,options);return options;
}
export const createPostgresFixture=(options:FixtureOptions={}):Promise<Fixture>=>postgresFixture(options);
async function postgresFixture(options:FixtureOptions,cloneFrom?:{control:string;name:string}): Promise<Fixture> {
  const controlUrl = assertPgControlUrl(process.env);
  const name = 'xph_oa_test_' + randomUUID().replaceAll('-','');
  const url = new URL(controlUrl);
  url.pathname = '/'+name;
  const control = new Client({connectionString:controlUrl.href,connectionTimeoutMillis:5000});
  await control.connect();
  let created = false;
  let evidenceStore:EvidenceFixtureStore|undefined,mainDb:Database|undefined;
  // Identifier is generated from a UUID, never supplied by a caller.
  const close = async () => {
    let storageError:unknown;
    try{evidenceStore?.close();}
    catch(error){if(error instanceof EvidenceError&&error.statusCode===409)throw error;storageError=error;}
    let removed=!created;
    try{if(created){await control.query('DROP DATABASE "'+name+'"');removed=true;}}
    finally{try{if(mainDb)retireFixtureDatabase(mainDb,removed);}finally{await control.end();}}
    if(storageError)throw storageError;
  };
  try {
    if(cloneFrom&&(controlUrl.href!==cloneFrom.control||!/^xph_oa_test_[0-9a-f]{32}$/.test(cloneFrom.name)))throw Error('Invalid fixture snapshot source');
    await control.query('CREATE DATABASE "'+name+'"'+(cloneFrom?' TEMPLATE "'+cloneFrom.name+'"':''));
    created = true;
    if(!cloneFrom)await migrateFixture('postgres',url.href,options);
    const db=mainDb=Database.postgresFixture(url.href),store=evidenceStore=EvidenceFixtureStore.isolated(db);
    const fork=()=>{const handle=db.forkFixture();bindEvidenceFixture(handle,store);return handle;};
    await verifyMigrationHistory(db,options);
    const cloneDatabaseForDispatchRestore=async(confirm:string)=>{
      assertNotProduction(process.env);if(confirm!==TEST_CONFIRM||!isFixturePrimary(db))throw Error('Offline isolated current source required');
      return store.withOffline(async()=>{const options=await dispatchRestorePrefix(db);return postgresFixture(options,{control:controlUrl.href,name});});
    };
    return {db,evidenceStore:store,fork,close,cloneDatabaseForDispatchRestore,migrate:async(next=options.throughSession?{throughMaster:true}:options.throughMaster?{throughSku:true}:options.throughSku?{throughParty:true}:options.throughParty?{throughWarehouse:true}:options.throughWarehouse?{throughEvidence:true}:options.throughEvidence?{throughRegister:true}:options.throughRegister?{throughPurchase:true}:options.throughPurchase?{throughFeatureConfiguration:true}:options.throughFeatureConfiguration?{throughReceiptArrival:true}:options.throughReceiptArrival?{throughReceiptDisposition:true}:options.throughReceiptDisposition?{throughGoodsReceiptPosting:true}:options.throughGoodsReceiptPosting?{throughGrade:true}:options.throughGrade?{throughManualSalesOrder:true}:options.throughManualSalesOrder?{throughStockReservation:true}:options.throughStockReservation?{throughStockDispatch:true}:options.throughStockDispatch?{throughDeliverySignature:true}:options.throughDeliverySignature?{throughRejectedReturn:true}:options.throughRejectedReturn?{throughSignedReturn:true}:options.throughSignedReturn?{throughCashAllocation:true}:options.throughCashAllocation?{throughInvoiceMatching:true}:options.throughInvoiceMatching?{throughDeliveryDraft:true}:options.throughDeliveryDraft?{throughSmartIntake:true}:options.throughSmartIntake?{throughQuarantineRecheck:true}:options.throughQuarantineRecheck?{throughInventoryCount:true}:options.throughInventoryCount?{throughIntakeSource:true}:{})=>{await migrateFixture('postgres',url.href,next);await verifyMigrationHistory(db,next);}};
  } catch(error) { await close(); throw error; }
}
export { setFixturePassword } from './session.js';

// D-B3a candidate: explicit fixture test only; no default registration.
export {DemandBoardCandidate} from './delivery/demand-board/read.js';
