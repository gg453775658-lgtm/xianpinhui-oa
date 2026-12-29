import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { HEALTH_ROUTE, createHealthResponse, healthResponseSchema } from '@xph/contracts';

export function buildApp(): FastifyInstance {
  // No business route, database connector, authentication or data bootstrap in OA-010A.
  const app = Fastify({
    logger: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 1024 * 1024,
  });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
  });
  app.get(HEALTH_ROUTE, {
    schema: { response: { 200: healthResponseSchema } },
  }, async (request) => createHealthResponse(request.id));
  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found', requestId: request.id });
  });
  app.setErrorHandler((error, request, reply) => {
    const status = typeof error === 'object' && error !== null && 'statusCode' in error ? error.statusCode : undefined;
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 500) {
      return reply.code(status).send({ code: 'REQUEST_REJECTED', message: 'Request rejected', requestId: request.id });
    }
    return reply.code(500).send({ code: 'INTERNAL_ERROR', message: 'Internal error', requestId: request.id });
  });
  return app;
}
