import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../apps/api/dist/app.js';
import { readLocalListenConfig } from '../apps/api/dist/config.js';

const route = '/api/v1/health';

test('health is minimal liveness only with server-generated distinct request identifiers', async (t) => {
  const app = buildApp();
  t.after(() => app.close());
  const first = await app.inject({ method: 'GET', url: route, headers: { 'x-request-id': 'untrusted' } });
  const second = await app.inject({ method: 'GET', url: route });
  assert.equal(first.statusCode, 200);
  const payload = first.json();
  assert.deepEqual(payload, { status: 'ok', service: 'xianpinhui-oa-api', readiness: 'not-configured', requestId: first.headers['x-request-id'] });
  assert.match(payload.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(payload.requestId, 'untrusted');
  assert.notEqual(payload.requestId, second.json().requestId);
  assert.equal(first.headers['cache-control'], 'no-store');
});

test('undefined private/business routes and unsupported methods do not pretend to succeed', async (t) => {
  const app = buildApp();
  t.after(() => app.close());
  for (const [method, url] of [['GET', '/api/v1/projects'], ['POST', route], ['POST', '/api/v1/receivables'], ['GET', '/api/v1/ready']]) {
    const response = await app.inject({ method, url });
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { code: 'NOT_FOUND', message: 'Route not found', requestId: response.headers['x-request-id'] });
  }
});

test('unsupported content is rejected without reflecting submitted data', async (t) => {
  const app = buildApp();
  t.after(() => app.close());
  const response = await app.inject({ method: 'POST', url: route, headers: { 'content-type': 'application/xml' }, payload: '<demo>[示例]</demo>' });
  assert.equal(response.statusCode, 404);
  assert.doesNotMatch(response.body, /demo|application\/xml/);
});

test('local startup has no public bind, rejects production and invalid port', () => {
  assert.deepEqual(readLocalListenConfig({}), { host: '127.0.0.1', port: 8789 });
  assert.deepEqual(readLocalListenConfig({ PORT: '4321', HOST: '0.0.0.0' }), { host: '127.0.0.1', port: 4321 });
  assert.throws(() => readLocalListenConfig({ NODE_ENV: 'production' }), /Production startup/);
  for (const port of ['0', '65536', '-1', '01', '1.5', 'abc', ' 123', '1\n', '']) {
    assert.throws(() => readLocalListenConfig({ PORT: port }), /PORT/);
  }
});

test('real local HTTP loopback server returns health payload and can close', async (t) => {
  const app = buildApp();
  t.after(() => app.close());
  const origin = await app.listen({ host: '127.0.0.1', port: 0 });
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
  const response = await fetch(origin + route);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.status, 'ok');
  assert.equal(payload.readiness, 'not-configured');
  assert.equal(payload.requestId, response.headers.get('x-request-id'));
});
