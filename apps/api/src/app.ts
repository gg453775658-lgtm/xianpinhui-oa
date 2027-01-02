import {registerDeliveryFulfillment} from './modules/delivery/fulfillment-routes.js';
import {registerInventoryCounts} from './modules/core/inventory-count-routes.js';
import {registerQuarantineRechecks} from './modules/core/quarantine-recheck-routes.js';
import {registerFixturePaperInvoiceRoutes,registerFixtureInvoiceMatchingRoutes} from './modules/core/invoice-reconcile/routes.js';
import {invoiceFinanceSources} from '@xph/db';
import {registerFixtureCashRoutes} from './modules/core/cash-allocation-routes.js';
import {registerFixtureSignedReturnRoutes} from './modules/core/signed-return-routes.js';
import {registerFixtureDeliveryOutcomeRoutes} from './modules/core/delivery-outcome-routes.js';
import {registerFixtureSignatureRoutes} from './modules/core/delivery-signature-routes.js';
import {registerFixtureReservationRoutes} from './modules/core/stock-reservation-routes.js';
import {registerFixtureFefoRoutes} from './modules/core/fefo-routes.js';
import {registerFixtureCustomerGradeRoutes} from './modules/core/customer-grade-routes.js';
import {registerFixtureGoodsReceiptPostingRoutes} from './modules/core/goods-receipt-posting-routes.js';
import {registerFixtureComplianceRuleRoutes} from './modules/core/compliance-rule-routes.js';
import {registerFixtureReceiptDispositionRoutes} from './modules/core/receipt-disposition-routes.js';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { HEALTH_ROUTE, createHealthResponse, healthResponseSchema } from '@xph/contracts';
import { registerFixtureAuthRoutes,type FixtureAuthConfig } from './modules/core/auth-routes.js';
import { registerFixtureMasterRoutes } from './modules/core/master-routes.js';
import { registerFixtureSkuRoutes } from './modules/core/sku-routes.js';
import { registerFixturePartyRoutes } from './modules/core/party-routes.js';
import { registerFixtureWarehouseRoutes } from './modules/core/warehouse-routes.js';

import {registerFixtureEvidenceRoutes} from './modules/core/evidence-attachment-routes.js';
import {registerFixtureEvidenceRegisterRoutes} from './modules/core/evidence-register-routes.js';
import type {EvidenceFixtureStore} from '@xph/db';
import {registerFixtureSalesRoutes} from './modules/core/sales-order-routes.js';
import {registerFixturePurchaseRoutes} from './modules/core/purchase-order-routes.js';
import {registerFixtureFeatureConfigurationRoutes} from './modules/core/feature-configuration-routes.js';
import {registerDraftServices} from './modules/delivery/order-draft-routes.js';
import {registerFixtureReceiptArrivalRoutes} from './modules/core/receipt-arrival-routes.js';

export function buildApp(options:Readonly<{fixtureAuth?:FixtureAuthConfig;fixtureEvidence?:EvidenceFixtureStore}>={}): FastifyInstance {
  // Default startup remains health-only. Auth and sample read surfaces require explicit isolation.
  if(options.fixtureEvidence&&!options.fixtureAuth)throw new Error('Evidence requires explicit fixture authentication');
  const app = Fastify({
    logger: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024,
    trustProxy: false,
    ajv: {customOptions:{removeAdditional:false,coerceTypes:false}},
  });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
  });
  app.get(HEALTH_ROUTE, {
    schema: { response: { 200: healthResponseSchema } },
  }, async (request) => createHealthResponse(request.id));
  if(options.fixtureAuth) {
    registerFixtureAuthRoutes(app,options.fixtureAuth);
    registerFixtureCashRoutes(app,options.fixtureAuth);
    registerFixturePaperInvoiceRoutes(app,options.fixtureAuth);
    registerFixtureInvoiceMatchingRoutes(app,options.fixtureAuth,invoiceFinanceSources);
    registerFixtureMasterRoutes(app,options.fixtureAuth);
    registerFixtureCustomerGradeRoutes(app,options.fixtureAuth);
    registerFixtureSkuRoutes(app,options.fixtureAuth);
    registerFixturePartyRoutes(app,options.fixtureAuth);
    registerFixtureWarehouseRoutes(app,options.fixtureAuth);
    registerFixtureSalesRoutes(app,options.fixtureAuth);
    registerFixturePurchaseRoutes(app,options.fixtureAuth);
    registerFixtureFeatureConfigurationRoutes(app,options.fixtureAuth);
    registerDraftServices(app,options.fixtureAuth);
    registerDeliveryFulfillment(app,options.fixtureAuth);
    registerFixtureReceiptArrivalRoutes(app,options.fixtureAuth);
    if(options.fixtureEvidence){
      registerQuarantineRechecks(app,options.fixtureAuth,options.fixtureEvidence);
      registerInventoryCounts(app,options.fixtureAuth);
      registerFixtureEvidenceRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureEvidenceRegisterRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureComplianceRuleRoutes(app,options.fixtureAuth);
      registerFixtureReceiptDispositionRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureGoodsReceiptPostingRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureReservationRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureSignatureRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureDeliveryOutcomeRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureSignedReturnRoutes(app,options.fixtureAuth,options.fixtureEvidence);
      registerFixtureFefoRoutes(app,options.fixtureAuth,options.fixtureEvidence);
    }
  }
  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found', requestId: request.id });
  });
  app.setErrorHandler((error, request, reply) => {
    const status = typeof error === 'object' && error !== null && 'statusCode' in error ? error.statusCode : undefined;
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 500) {
      const code=status===401?'UNAUTHENTICATED':status===403?'FORBIDDEN':status===429?'RATE_LIMITED':'REQUEST_REJECTED';
      return reply.code(status).send({ code, message: 'Request rejected', requestId: request.id });
    }
    return reply.code(500).send({ code: 'INTERNAL_ERROR', message: 'Internal error', requestId: request.id });
  });
  return app;
}
