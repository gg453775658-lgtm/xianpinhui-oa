import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURE_PLANNING_KEYS, FEATURE_PLANNING_CATALOG, evaluateFeaturePlanning, evaluateExampleFeaturePlanning,
} from '../../packages/domain/dist/core/feature-planning.js';

const core = [
  'core.master', 'core.procurement', 'core.warehouse', 'core.sales',
  'core.finance', 'core.invoice', 'core.admin', 'core.project', 'core.documents',
];
const delivery = [
  'delivery.orders', 'delivery.prices', 'delivery.demand', 'delivery.rfq',
  'delivery.pick', 'delivery.dispatch', 'delivery.inventoryOps', 'delivery.settlementReports',
  'delivery.commissions', 'delivery.expenseAllocation',
];
const smart = [
  'smart.aiIntake', 'smart.aiCloudFree', 'smart.merge', 'smart.repurchase', 'smart.commonList',
  'smart.cutoff', 'smart.credit', 'smart.orderChecks', 'smart.actualWeight', 'smart.reverseWorkflow',
  'smart.statementReview', 'smart.tempZone', 'smart.binPolicy', 'smart.supplierScore',
  'smart.traceCode', 'smart.foodSafetyExport', 'smart.analytics',
];

function realDenied(input, disposition) {
  const result = evaluateFeaturePlanning(input);
  assert.equal(result.purpose, 'CATALOG_ONLY');
  assert.equal(result.disposition, disposition);
  assert.equal(result.newEntryCandidate, false);
  assert.equal(result.actualAccessGranted, false);
  assert.equal(result.completion, 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT');
  assert(Object.isFrozen(result));
}

test('[示例] feature planning exact immutable 36-key directory: 9 core and all 27 extensions unavailable', () => {
  assert.deepEqual(FEATURE_PLANNING_KEYS, [...core, ...delivery, ...smart]);
  assert.equal(new Set(FEATURE_PLANNING_KEYS).size, 36);
  assert.deepEqual(FEATURE_PLANNING_CATALOG.map(item => item.key), FEATURE_PLANNING_KEYS);
  assert(Object.isFrozen(FEATURE_PLANNING_KEYS));
  assert(Object.isFrozen(FEATURE_PLANNING_CATALOG));
  for (const item of FEATURE_PLANNING_CATALOG) {
    assert(Object.isFrozen(item));
    assert.equal(item.zone, item.key.split('.')[0]);
    assert.equal(item.status, item.zone === 'core' ? 'CORE_UNCONFIGURABLE' : 'NOT_IMPLEMENTED');
    assert.throws(() => { item.status = 'ENABLED'; }, TypeError);
    if (item.prerequisites !== null) {
      assert(Object.isFrozen(item.prerequisites));
      assert(Object.isFrozen(item.prerequisites.featureKeys));
      assert(Object.isFrozen(item.prerequisites.capabilityLabels));
      assert.throws(() => item.prerequisites.featureKeys.push('core.admin'), TypeError);
    }
  }
  assert.throws(() => FEATURE_PLANNING_KEYS.push('smart.external'), TypeError);
  assert.throws(() => FEATURE_PLANNING_CATALOG.push({}), TypeError);
});

test('[示例] feature planning freezes only price, ordinary-order, AI-intake and cloud hard-gate prerequisites', () => {
  const recorded = FEATURE_PLANNING_CATALOG.filter(item => item.prerequisites !== null);
  assert.deepEqual(recorded.map(item => item.key).sort(), [
    'delivery.orders', 'delivery.prices', 'smart.aiCloudFree', 'smart.aiIntake',
  ]);
  const actual = Object.fromEntries(recorded.map(item => [item.key, item.prerequisites]));
  assert.deepEqual(actual, {
    'delivery.prices': { featureKeys: [], capabilityLabels: [
      'core.customer-project-service', 'core.sku-unit-service', 'core.customer-grade-service', 'delivery.price-service',
    ] },
    'delivery.orders': { featureKeys: ['delivery.prices'], capabilityLabels: ['core.ordinary-sales-draft-service'] },
    'smart.aiIntake': { featureKeys: ['delivery.orders', 'delivery.prices'],
      capabilityLabels: ['core.safe-attachment-service', 'smart.ai-intake-service'] },
    'smart.aiCloudFree': { featureKeys: ['smart.aiIntake'], capabilityLabels: ['smart.cloud-free-hard-gate'] },
  });
  for (const item of FEATURE_PLANNING_CATALOG.filter(item => !recorded.includes(item))) {
    assert.equal(item.prerequisites, null); // not a declaration of dependency-free eligibility
  }
});

test('[示例] feature planning never configures existing core and cannot turn on any official extension', () => {
  for (const key of core) {
    realDenied({ key }, 'CORE_UNCONFIGURABLE');
    realDenied({ key, configuration: { state: 'DISABLED', roleLabels: [] } }, 'CORE_UNCONFIGURABLE');
    realDenied({ key, configuration: { state: 'ENABLED', roleLabels: ['OWNER'] } }, 'CORE_UNCONFIGURABLE');
  }
  for (const key of [...delivery, ...smart]) {
    realDenied({ key }, 'NOT_IMPLEMENTED');
    for (const state of ['DISABLED', 'ENABLED', 'DRAINING']) {
      realDenied({ key, configuration: { state, roleLabels: ['OWNER', 'SALESPERSON'] } }, 'NOT_IMPLEMENTED');
    }
  }
});

test('[示例] feature planning rejects caller-supplied implementation/readiness, unknown keys and malformed role labels', () => {
  for (const key of ['delivery.unknown', 'constructor', '__proto__', 'example.entry', 'delivery.prices\n']) {
    realDenied({ key }, 'UNKNOWN_KEY');
  }
  for (const bad of [
    { key: 'delivery.prices', implemented: true },
    { key: 'delivery.prices', readiness: true },
    { key: 'delivery.prices', configuration: { state: 'ENABLED', roleLabels: ['OWNER'], implemented: true } },
    { key: 'delivery.prices', configuration: { state: 'NOT_IMPLEMENTED', roleLabels: ['OWNER'] } },
    { key: 'delivery.prices', configuration: { state: 'ENABLED', roleLabels: ['DRIVER'] } },
    { key: 'delivery.prices', configuration: { state: 'ENABLED', roleLabels: ['AI_OPERATOR'] } },
    { key: 'delivery.prices', configuration: { state: 'ENABLED', roleLabels: ['OWNER', 'OWNER'] } },
    { key: 'delivery.prices', configuration: { state: 'ENABLED', roleLabels: 'OWNER' } },
    { key: 'delivery.prices', configuration: undefined },
    {}, null, [], 'delivery.prices', { key: 1 },
  ]) realDenied(bad, 'INVALID_INPUT');
  let ran = false;
  const accessor = { get key() { ran = true; return 'delivery.prices'; } };
  realDenied(accessor, 'INVALID_INPUT');
  assert.equal(ran, false);
});

// Every configurable scenario below is EXAMPLE_ONLY in a disjoint namespace.
// These labels are invented candidates, never authenticated subjects or grants.
const node = (key, dependencies = [], capabilities = [], implemented = true) => ({ key, implemented, dependencies, capabilities });
const policy = (key, state = 'ENABLED', roleLabels = ['OWNER']) => ({ key, state, roleLabels });
function sample(overrides = {}) {
  return {
    purpose: 'EXAMPLE_ONLY', key: 'example.entry',
    nodes: [node('example.entry', ['example.dependency'], ['example.cap.ready']), node('example.dependency')],
    configurations: [policy('example.entry'), policy('example.dependency')],
    readyCapabilityLabels: ['example.cap.ready'], eligibleRoleLabels: ['OWNER'],
    ...overrides,
  };
}
function checked(input, disposition, candidate = []) {
  const result = evaluateExampleFeaturePlanning(input);
  assert.deepEqual(result, {
    purpose: 'EXAMPLE_ONLY', disposition, candidateRoleLabels: candidate,
    actualAccessGranted: false, completion: 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT',
  });
  assert(Object.isFrozen(result));
  assert(Object.isFrozen(result.candidateRoleLabels));
  return result;
}
test('[示例] feature planning EXAMPLE_ONLY cannot address official keys or become a real grant', () => {
  checked(sample(), 'EXAMPLE_NEW_ENTRY_CANDIDATE', ['OWNER']);
  const realNode = node('delivery.prices');
  checked(sample({ key: 'delivery.prices', nodes: [realNode], configurations: [policy('delivery.prices')] }), 'INVALID_INPUT');
  checked(sample({ nodes: [node('example.entry', ['delivery.prices']), realNode] }), 'INVALID_GRAPH');
  checked(sample({ purpose: 'CATALOG_ONLY' }), 'INVALID_INPUT');
  checked(sample({ actorId: 'fake' }), 'INVALID_INPUT');
  checked(sample({ key: 'example.unknown' }), 'UNKNOWN_KEY');
});

test('[示例] feature planning EXAMPLE_ONLY denies not implemented, absent configuration, disabled and draining', () => {
  checked(sample({ nodes: [node('example.entry', ['example.dependency'], ['example.cap.ready'], false), node('example.dependency')] }),
    'NOT_IMPLEMENTED');
  checked(sample({ configurations: [policy('example.dependency')] }), 'MISSING_CONFIG');
  checked(sample({ configurations: [policy('example.entry', 'DISABLED'), policy('example.dependency')] }), 'DISABLED');
  checked(sample({ configurations: [policy('example.entry', 'DRAINING'), policy('example.dependency')] }), 'DRAINING');
  checked(sample({ configurations: [policy('example.entry'), policy('example.dependency', 'DRAINING')] }), 'DEPENDENCY_NOT_READY');
  checked(sample({ configurations: [policy('example.entry')] }), 'DEPENDENCY_NOT_READY');
  checked(sample({ nodes: [node('example.entry', ['example.dependency'], ['example.cap.ready']), node('example.dependency', [], [], false)] }),
    'DEPENDENCY_NOT_READY');
});

test('[示例] feature planning EXAMPLE_ONLY rejects missing capability or dependency, invented readiness and graph keys', () => {
  checked(sample({ readyCapabilityLabels: [] }), 'DEPENDENCY_NOT_READY');
  checked(sample({ readyCapabilityLabels: ['example.cap.ready', 'example.cap.invented'] }), 'INVALID_GRAPH');
  checked(sample({ nodes: [node('example.entry', ['example.missing'], ['example.cap.ready'])] }), 'INVALID_GRAPH');
  checked(sample({ nodes: [node('example.entry'), node('example.entry')] }), 'INVALID_GRAPH');
  checked(sample({ nodes: [node('example.entry', ['example.dependency', 'example.dependency']), node('example.dependency')] }), 'INVALID_GRAPH');
  checked(sample({ configurations: [policy('example.entry'), policy('example.entry')] }), 'INVALID_INPUT');
  checked(sample({ configurations: [policy('example.entry'), policy('example.unknown')] }), 'INVALID_INPUT');
});

test('[示例] feature planning EXAMPLE_ONLY rejects self, transitive and unrelated cycles before candidate evaluation', () => {
  checked(sample({ nodes: [node('example.entry', ['example.entry'], ['example.cap.ready'])], configurations: [policy('example.entry')] }), 'CYCLE');
  checked(sample({ nodes: [node('example.entry', ['example.dependency'], ['example.cap.ready']), node('example.dependency', ['example.entry'])] }), 'CYCLE');
  checked(sample({ nodes: [
    ...sample().nodes, node('example.a', ['example.b']), node('example.b', ['example.a']),
  ] }), 'CYCLE');
});

test('[示例] feature planning EXAMPLE_ONLY role labels must be valid, distinct and form a single intersection', () => {
  for (const roleLabels of [['DRIVER'], ['AI_CAPTURE'], ['OWNER', 'OWNER'], ['OWNER\n'], 'OWNER', Array(1)]) {
    checked(sample({ configurations: [policy('example.entry', 'ENABLED', roleLabels), policy('example.dependency')] }), 'INVALID_INPUT');
  }
  checked(sample({ eligibleRoleLabels: ['OWNER', 'FINANCE'], configurations: [
    policy('example.entry', 'ENABLED', ['OWNER']), policy('example.dependency', 'ENABLED', ['FINANCE']),
  ] }), 'ROLE_INTERSECTION_EMPTY');
  checked(sample({ eligibleRoleLabels: [] }), 'ROLE_INTERSECTION_EMPTY');
  checked(sample({ eligibleRoleLabels: ['FINANCE'] }), 'ROLE_INTERSECTION_EMPTY');
  checked(sample({ eligibleRoleLabels: ['FINANCE', 'OWNER'], configurations: [
    policy('example.entry', 'ENABLED', ['OWNER', 'FINANCE']), policy('example.dependency', 'ENABLED', ['FINANCE']),
  ] }), 'EXAMPLE_NEW_ENTRY_CANDIDATE', ['FINANCE']);
});

test('[示例] feature planning EXAMPLE_ONLY supports bounded dense acyclic graphs without mutating inputs', () => {
  const keys = Array.from({ length: 36 }, (_, index) => `example.node-${index}`);
  const nodes = keys.map((key, index) => Object.freeze({
    ...node(key, Object.freeze(keys.slice(0, index))), capabilities: Object.freeze([]),
  }));
  const configurations = keys.map(key => Object.freeze(policy(key, 'ENABLED', Object.freeze(['OWNER']))));
  const input = Object.freeze({
    purpose: 'EXAMPLE_ONLY', key: keys.at(-1), nodes: Object.freeze(nodes), configurations: Object.freeze(configurations),
    eligibleRoleLabels: Object.freeze(['OWNER']), readyCapabilityLabels: Object.freeze([]),
  });
  const first = checked(input, 'EXAMPLE_NEW_ENTRY_CANDIDATE', ['OWNER']);
  checked(input, 'EXAMPLE_NEW_ENTRY_CANDIDATE', ['OWNER']);
  assert.throws(() => first.candidateRoleLabels.push('ADMIN'), TypeError);
  assert.deepEqual(input.eligibleRoleLabels, ['OWNER']);
});

test('[示例] feature planning EXAMPLE_ONLY dependency-free examples do not claim official ready dependencies or completion', () => {
  const result = checked({
    purpose: 'EXAMPLE_ONLY', key: 'example.single', nodes: [node('example.single')],
    configurations: [policy('example.single', 'ENABLED', ['OWNER', 'ADMIN'])],
    readyCapabilityLabels: [], eligibleRoleLabels: ['ADMIN', 'OWNER'],
  }, 'EXAMPLE_NEW_ENTRY_CANDIDATE', ['OWNER', 'ADMIN']);
  assert.equal(result.actualAccessGranted, false);
  assert.equal(result.completion, 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT');
  realDenied({ key: 'delivery.inventoryOps', configuration: { state: 'ENABLED', roleLabels: ['OWNER'] } }, 'NOT_IMPLEMENTED');
});
