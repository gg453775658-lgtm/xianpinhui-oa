import {runInventoryCounts} from './core/inventory-count-suite.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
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
test('PostgreSQL actual 00500 SKU immutable unit and project master, real scoped Web/Mini and precise conversion',async t=>runSkuSuite(t,await createPostgresFixture({throughSku:true})));
test('PostgreSQL actual populated previous-four-migration upgrade to SKU, six-role old sessions revoked',async t=>runSkuUpgrade(t,await createPostgresFixture({throughMaster:true})));

import {runPartySuite,runPartyUpgrade} from './core/supplier-manufacturer-suite.mjs';
test('PostgreSQL actual 00600 supplier/manufacturer canonical and scoped two-channel procurement choices',async t=>runPartySuite(t,await createPostgresFixture()));
test('PostgreSQL actual populated 00500 to 00600 upgrade, OWNER-only session invalidation and preserved SKU/ledger',async t=>runPartyUpgrade(t,await createPostgresFixture({throughSku:true})));

import {runWarehouseSuite,runWarehouseUpgrade} from './core/warehouse-master-suite.mjs';
test('PostgreSQL actual 00700 warehouse profiles on original anchors and same-role double scoped picker',async t=>runWarehouseSuite(t,await createPostgresFixture()));
test('PostgreSQL actual populated 00600 to 00700 upgrade, old scope/parties/SKU/ledger preserved',async t=>runWarehouseUpgrade(t,await createPostgresFixture({throughParty:true})));

import {runEvidenceSuite,runEvidenceCapacity,runEvidenceUpgrade} from './core/evidence-attachment-suite.mjs';
test('PostgreSQL actual 00800 immutable safe evidence originals, scoped two-channel HTTP and offline copied references',async t=>runEvidenceSuite(t,await createPostgresFixture(),createPostgresFixture));
test('PostgreSQL actual isolated bounded evidence store',async t=>runEvidenceCapacity(t,createPostgresFixture));
test('PostgreSQL actual nonempty 00700 upgrade: existing records and precise OWNER/PURCHASER invalidation',async t=>runEvidenceUpgrade(t,await createPostgresFixture({throughWarehouse:true})));

import {runRegisterSuite,runRegisterUpgrade} from './core/evidence-register-suite.mjs';
test('PostgreSQL actual 00900 evidence register, independent review and verified version-bound original',async t=>runRegisterSuite(t,await createPostgresFixture(),createPostgresFixture));
test('PostgreSQL populated 00800 to 00900 preservation and true 8/9 attachment manifest recovery',async t=>runRegisterUpgrade(t,await createPostgresFixture({throughEvidence:true}),createPostgresFixture));

import {runPurchaseSuite,runPurchaseUpgrade} from './core/purchase-order-suite.mjs';
test('PostgreSQL actual 01000 purchase order immutable plan, exact price/tax and independent review',async t=>runPurchaseSuite(t,await createPostgresFixture()));
test('PostgreSQL real populated 00900 to 01000 purchase migration, historic evidence/ledger and old six-role sessions',async t=>runPurchaseUpgrade(t,await createPostgresFixture({throughRegister:true}),createPostgresFixture));

import {runFeatureSuite,runFeatureUpgrade} from './core/feature-configuration-suite.mjs';
test('PostgreSQL actual 01100 disabled-only feature catalogue and independent current OWNER approvals',async t=>runFeatureSuite(t,await createPostgresFixture({throughInvoiceMatching:true}),createPostgresFixture));
test('PostgreSQL actual populated 01000 to 01100 migration, precise OWNER session revocation and evidence recovery',async t=>runFeatureUpgrade(t,await createPostgresFixture({throughPurchase:true}),createPostgresFixture));

import {runArrivalSuite,runArrivalUpgrade} from './core/receipt-arrival-suite.mjs';
test('PostgreSQL actual 01200 physical receipt, independently confirmed facts and nonprice scoped reads',async t=>runArrivalSuite(t,await createPostgresFixture()));
test('PostgreSQL actual populated 011→012 upgrade, true evidence-reference preservation and scoped session',async t=>runArrivalUpgrade(t,await createPostgresFixture({throughPurchase:true}),createPostgresFixture));

import {runDispositionSuite,runDispositionUpgrade,runDispositionClockSuite} from './core/receipt-disposition-suite.mjs';
test('PostgreSQL actual 01300 independently reviewed quantity disposition, explicit policy and V3 attachment references',async t=>runDispositionSuite(t,await createPostgresFixture(),createPostgresFixture));
test('PostgreSQL genuine populated 12→13 migration preserving D1/11/09/ledger and exact affected login tokens',async t=>runDispositionUpgrade(t,await createPostgresFixture({throughPurchase:true})));
test('PostgreSQL actual R2 trusted causal clock bounds and stable historical receipts',async t=>runDispositionClockSuite(t,await createPostgresFixture()));

import {runGoodsSuite,runGoodsUpgrade} from './core/goods-receipt-posting-suite.mjs';
test('PostgreSQL actual OA014 goods receipt atomic posting plus real private ledger',async t=>runGoodsSuite(t,await createPostgresFixture(),createPostgresFixture));
test('PostgreSQL actual populated 13→14 keeps actual independent approvals, V3 originals and existing sessions',async t=>runGoodsUpgrade(t,await createPostgresFixture({throughReceiptDisposition:true}),createPostgresFixture));

import {runGradeSuite,runGradeUpgrade} from './core/customer-grade-suite.mjs';
test('PostgreSQL actual 015 grade independent current role approvals',async t=>runGradeSuite(t,await createPostgresFixture()));
test('PostgreSQL populated 14→15 retains actual GR/AP, scoped role sessions and V3 originals',async t=>runGradeUpgrade(t,await createPostgresFixture({throughGoodsReceiptPosting:true}),createPostgresFixture));

import {runFefoSuite,runFefoUpgrade} from './core/fefo-suite.mjs';
test('PostgreSQL actual OA014-B scoped current quality and FEFO candidate reads',async t=>runFefoSuite(t,await createPostgresFixture()));
test('PostgreSQL actual populated 14→15 read eligibility and unchanged V3 restore',async t=>runFefoUpgrade(t,await createPostgresFixture({throughGoodsReceiptPosting:true}),createPostgresFixture));

import {runSalesSuite} from './core/sales-order-suite.mjs';
test('PostgreSQL 016 manual sales source, independent approvals and zero fulfillment/financial side effects',async t=>runSalesSuite(t,await createPostgresFixture()));
import {runSignatures} from './core/signature-suite.mjs';
import {runSignatureExtremes} from './core/signature-extremes.mjs';
test('PostgreSQL 01900 actual independent signature and receivable',async t=>runSignatures(t,await createPostgresFixture({throughStockDispatch:true}),createPostgresFixture));
test('PostgreSQL 01900 actual signed-int64 sale/transit boundaries',async t=>runSignatureExtremes(t,await createPostgresFixture()));
import {runDispatches} from './core/dispatch-suite.mjs';
test('PostgreSQL 01800 formal dispatch and in-transit inventory',async t=>runDispatches(t,await createPostgresFixture({throughStockReservation:true}),createPostgresFixture));
import {runReservations} from './core/reservation-suite.mjs';
test('PostgreSQL 01700 real customer policy, reservations, explicit terminal, nonempty upgrade and conservation',async t=>runReservations(t,await createPostgresFixture({throughManualSalesOrder:true}),createPostgresFixture));
import {runRejectedReturns} from './core/rejected-return-suite.mjs';
test('PostgreSQL 02000 actual refusal, return and quarantine',async t=>runRejectedReturns(t,await createPostgresFixture({throughDeliverySignature:true}),createPostgresFixture));
import {runReturnPressure,runReturnExtremes} from './core/rejected-return-pressure.mjs';
test('PostgreSQL 02000 real wide return and more than 200 source pages',async t=>runReturnPressure(t,await createPostgresFixture()));
test('PostgreSQL 02000 actual int64 return cost',async t=>runReturnExtremes(t,await createPostgresFixture()));

import {signedReturnHttp} from './core/signed-return/http-suite.mjs';
test('PostgreSQL 02100 signed physical return and evidenced value correction',async()=>signedReturnHttp(await createPostgresFixture()));

import {cashHttp} from './core/cash-allocation/http-suite.mjs';
test('[示例] PostgreSQL022 real internal cash registration/partial and reversal approvals/actual journal',async t=>cashHttp(t,await createPostgresFixture()));

import {runInvoiceReconciliation} from './core/invoice-reconcile/http-suite.mjs';
test('[示例] PostgreSQL 02300 actual independent paper invoice matching and project ledger',async t=>runInvoiceReconciliation(t,await createPostgresFixture()));

import {runDraftServicesSuite as runDelivery024Suite} from './delivery/draft-services-024-suite.mjs';
test('024 [示例] actual PostgreSQL role-scoped delivery draft, no posting',async t=>runDelivery024Suite(t,await createPostgresFixture({throughDeliveryDraft:true})));
import {runDraftServicesSuite} from './delivery/draft-services-suite.mjs';
test('024/025 [示例] actual PostgreSQL role-scoped delivery and text drafts, no posting',async t=>runDraftServicesSuite(t,await createPostgresFixture()));

import {runHistoricalDraftUpgrade} from './delivery/historical-draft-upgrade-suite.mjs';
test('[示例] PostgreSQL populated 023→024→025 retains manual sale and prior feature decision',async t=>runHistoricalDraftUpgrade(t,await createPostgresFixture({throughInvoiceMatching:true})));

import {runQualityTasks} from './core/receipt-disposition-quality-tasks-suite.mjs';
test('PostgreSQL actual ADMIN quality task discovery and original independent review',async()=>runQualityTasks(await createPostgresFixture()));

import {runRechecks} from './core/quarantine-recheck-suite.mjs';
test('PostgreSQL 02600 [示例] 真实隔离实物、三类来源、多轮独立复核、账与资产不变',async t=>runRechecks(t,await createPostgresFixture({throughSmartIntake:true})));

test('PostgreSQL 02700 [示例] 两人盲盘、逐层差异与水位，不改库存/成本/账',async t=>runInventoryCounts(t,await createPostgresFixture({throughQuarantineRecheck:true})));

import {runIsolatedRecoveryDrill} from './core/recovery-drill/scenario.mjs';
test('PostgreSQL [示例] C-B6a independent fixture recovery, whole data/evidence, fresh roles and incomplete package rejection',async()=>{
 const report=await runIsolatedRecoveryDrill('postgres');
 assert.equal(report.status,'VERIFIED');assert.equal(report.checks.integrity.kind,'POSTGRES_RELATIONAL');
 assert(report.checks.integrity.constraintCount>0);
 assert.equal(report.checks.restoredRoles.freshLogins,14);assert(report.checks.incompletePackageRejected);
});
import {runDeliveryFulfillment} from './delivery/fulfillment-db4-suite.mjs';
test('PostgreSQL [示例] 02900 manual picking and actual delivery outcome',async t=>runDeliveryFulfillment(t,await createPostgresFixture({throughIntakeSource:true})));

// Final-product registrations, each with its own full actual PostgreSQL fixture.
import './delivery/demand-board-postgres.mjs';
import {runSupplierReceiptPerformance} from './core/supplier-receipt-performance-suite.mjs';
test('PostgreSQL [示例] supplier receipt facts: date denominator, independent disposition, scope and immutable history',async t=>runSupplierReceiptPerformance(t,await createPostgresFixture()));
