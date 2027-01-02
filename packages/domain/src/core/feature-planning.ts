/**
 * OA-011-feature-planning. Pure catalogue/planning only, NOT an authorizer,
 * release switch, feature store, route registration or business gate.
 */
const CORE_KEYS = Object.freeze([
  'core.master', 'core.procurement', 'core.warehouse', 'core.sales',
  'core.finance', 'core.invoice', 'core.admin', 'core.project', 'core.documents',
] as const);
const DELIVERY_KEYS = Object.freeze([
  'delivery.orders', 'delivery.prices', 'delivery.demand', 'delivery.rfq',
  'delivery.pick', 'delivery.dispatch', 'delivery.inventoryOps',
  'delivery.settlementReports', 'delivery.commissions', 'delivery.expenseAllocation',
] as const);
const SMART_KEYS = Object.freeze([
  'smart.aiIntake', 'smart.aiCloudFree', 'smart.merge', 'smart.repurchase',
  'smart.commonList', 'smart.cutoff', 'smart.credit', 'smart.orderChecks',
  'smart.actualWeight', 'smart.reverseWorkflow', 'smart.statementReview',
  'smart.tempZone', 'smart.binPolicy', 'smart.supplierScore', 'smart.traceCode',
  'smart.foodSafetyExport', 'smart.analytics',
] as const);
export const FEATURE_PLANNING_KEYS = Object.freeze([...CORE_KEYS, ...DELIVERY_KEYS, ...SMART_KEYS]);
export type FeaturePlanningKey = typeof FEATURE_PLANNING_KEYS[number] | 'delivery.fileImport' | 'smart.imageIntake';
type Zone = 'core' | 'delivery' | 'smart';
type FrozenPrerequisites = Readonly<{
  featureKeys: readonly FeaturePlanningKey[];
  // Descriptive, unreleased capability labels, not registered permission/action codes.
  capabilityLabels: readonly string[];
}>;
export type FeaturePlanningEntry = Readonly<{
  key: FeaturePlanningKey;
  zone: Zone;
  status: 'CORE_UNCONFIGURABLE' | 'NOT_IMPLEMENTED';
  // null = dependencies have NOT been frozen, never an empty ready dependency list.
  prerequisites: FrozenPrerequisites | null;
}>;
function prerequisites(features: readonly FeaturePlanningKey[], labels: readonly string[]): FrozenPrerequisites {
  return Object.freeze({ featureKeys: Object.freeze([...features]), capabilityLabels: Object.freeze([...labels]) });
}
function frozenPrerequisites(key: FeaturePlanningKey): FrozenPrerequisites | null {
  switch (key) {
    case 'delivery.prices': return prerequisites([], [
      'core.customer-project-service', 'core.sku-unit-service', 'core.customer-grade-service', 'delivery.price-service',
    ]);
    case 'delivery.orders': return prerequisites(['delivery.prices'], ['core.ordinary-sales-draft-service']);
    case 'smart.aiIntake': return prerequisites(['delivery.orders', 'delivery.prices'], [
      'core.safe-attachment-service', 'smart.ai-intake-service',
    ]);
    case 'delivery.fileImport': return prerequisites(['delivery.orders','delivery.prices'],['intake.private-original','intake.human-confirm']);
    case 'smart.imageIntake': return prerequisites(['smart.aiIntake','delivery.orders','delivery.prices'],['intake.private-original','intake.local-image','intake.human-confirm']);
    case 'smart.aiCloudFree': return prerequisites(['smart.aiIntake'], ['smart.cloud-free-hard-gate']);
    default: return null;
  }
}
function entries(zone: Zone, keys: readonly FeaturePlanningKey[]): FeaturePlanningEntry[] {
  return keys.map(key => Object.freeze({
    key, zone, status: zone === 'core' ? 'CORE_UNCONFIGURABLE' : 'NOT_IMPLEMENTED',
    prerequisites: frozenPrerequisites(key),
  }));
}
/** The entire real catalogue is immutable, including prerequisites and their arrays. */
export const FEATURE_PLANNING_CATALOG: readonly FeaturePlanningEntry[] = Object.freeze([
  ...entries('core', CORE_KEYS), ...entries('delivery', DELIVERY_KEYS), ...entries('smart', SMART_KEYS),
]);

// Keep the original 011 planning-only snapshot stable. 028 extends the real versioned registry.
export const FEATURE_RUNTIME_CATALOG:readonly FeaturePlanningEntry[]=Object.freeze([...FEATURE_PLANNING_CATALOG,...entries('delivery',['delivery.fileImport']),...entries('smart',['smart.imageIntake'])]);

// These are names for isolated planning examples only. Not a role catalogue,
// identity, scope lookup, permission definition, or actual grant.
const EXAMPLE_ROLE_LABELS = Object.freeze(['OWNER', 'FINANCE', 'ADMIN', 'WAREHOUSE', 'PURCHASER', 'SALESPERSON'] as const);
type ExampleRole = typeof EXAMPLE_ROLE_LABELS[number];
type ExampleState = 'DISABLED' | 'ENABLED' | 'DRAINING';
type PlainObject = Record<string, unknown>;

function shape(value: unknown, required: readonly string[], optional: readonly string[] = []): value is PlainObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Reflect.ownKeys(value);
  return required.every(key => Object.hasOwn(value, key)) && keys.every(key =>
    typeof key === 'string' && (required.includes(key) || optional.includes(key)) &&
    Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'));
}
function distinctStrings(value: unknown, max: number, predicate: (value: string) => boolean): string[] | null {
  if (!Array.isArray(value) || value.length > max) return null;
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !predicate(item) || result.includes(item)) return null;
    result.push(item);
  }
  return result;
}
function isExampleRole(value: unknown): value is ExampleRole {
  return typeof value === 'string' && (EXAMPLE_ROLE_LABELS as readonly string[]).includes(value);
}
function roles(value: unknown): ExampleRole[] | null {
  const list = distinctStrings(value, EXAMPLE_ROLE_LABELS.length, isExampleRole);
  return list === null ? null : EXAMPLE_ROLE_LABELS.filter(role => list.includes(role));
}
function isState(value: unknown): value is ExampleState {
  return value === 'DISABLED' || value === 'ENABLED' || value === 'DRAINING';
}
type PlanDisposition = 'INVALID_INPUT' | 'UNKNOWN_KEY' | 'CORE_UNCONFIGURABLE' | 'NOT_IMPLEMENTED';
export type FeaturePlanningResult = Readonly<{
  purpose: 'CATALOG_ONLY';
  key: FeaturePlanningKey | null;
  disposition: PlanDisposition;
  newEntryCandidate: false;
  actualAccessGranted: false;
  completion: 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT';
}>;
function catalogueResult(disposition: PlanDisposition, key: FeaturePlanningKey | null = null): FeaturePlanningResult {
  return Object.freeze({
    purpose: 'CATALOG_ONLY', key, disposition, newEntryCandidate: false, actualAccessGranted: false,
    completion: 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT',
  });
}
/**
 * No caller-supplied implementation/readiness/role grant override exists.
 * A hypothetical config is accepted only for fail-closed planning validation.
 * CORE_UNCONFIGURABLE means this registry does NOT decide existing core routes.
 */
export function evaluateFeaturePlanning(input: unknown): FeaturePlanningResult {
  if (!shape(input, ['key'], ['configuration'])) return catalogueResult('INVALID_INPUT');
  if (typeof input.key !== 'string') return catalogueResult('INVALID_INPUT');
  const item = FEATURE_PLANNING_CATALOG.find(candidate => candidate.key === input.key);
  if (!item) return catalogueResult('UNKNOWN_KEY');
  if (Object.hasOwn(input, 'configuration')) {
    const cfg = input.configuration;
    if (!shape(cfg, ['state', 'roleLabels']) || !isState(cfg.state) || roles(cfg.roleLabels) === null) {
      return catalogueResult('INVALID_INPUT', item.key);
    }
  }
  // The real directory has no implemented extension. Config cannot change that.
  return catalogueResult(item.status, item.key);
}

/*
 * EXAMPLE_ONLY state-graph exercise. Uses a disjoint namespace and fixed input
 * shapes. No real key, runtime readiness, employee or actual action is accepted.
 * Never use these sample labels/decisions in an HTTP route or for access.
 */
const MAX_EXAMPLE_NODES = 36;
const EXAMPLE_KEY = /^example\.[a-z][a-z0-9-]{0,31}$/;
const EXAMPLE_CAPABILITY = /^example\.cap\.[a-z][a-z0-9-]{0,31}$/;
const isExampleKey = (key: string): boolean => key.trim() === key && EXAMPLE_KEY.test(key);
const isExampleCapability = (key: string): boolean => key.trim() === key && EXAMPLE_CAPABILITY.test(key);
interface ExampleNode {
  readonly implemented: boolean;
  readonly dependencies: readonly string[];
  readonly capabilities: readonly string[];
}
interface ExamplePolicy { readonly state: ExampleState; readonly roleLabels: readonly ExampleRole[] }
type ExampleDenial =
  'INVALID_INPUT' | 'UNKNOWN_KEY' | 'INVALID_GRAPH' | 'CYCLE' |
  'NOT_IMPLEMENTED' | 'MISSING_CONFIG' | 'DISABLED' | 'DRAINING' |
  'DEPENDENCY_NOT_READY' | 'ROLE_INTERSECTION_EMPTY';
export type ExampleFeatureResult = Readonly<{
  purpose: 'EXAMPLE_ONLY';
  disposition: ExampleDenial | 'EXAMPLE_NEW_ENTRY_CANDIDATE';
  candidateRoleLabels: readonly ExampleRole[];
  actualAccessGranted: false;
  completion: 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT';
}>;
function exampleResult(disposition: ExampleFeatureResult['disposition'], candidate: readonly ExampleRole[] = []): ExampleFeatureResult {
  return Object.freeze({
    purpose: 'EXAMPLE_ONLY', disposition, candidateRoleLabels: Object.freeze([...candidate]),
    actualAccessGranted: false, completion: 'NOT_EVALUATED_NO_AUTHORIZED_OBJECT',
  });
}

/**
 * Exercises configured roles, dependency graph and state only in synthetic
 * examples. Even a candidate is not an access decision or completion permit.
 */
export function evaluateExampleFeaturePlanning(input: unknown): ExampleFeatureResult {
  if (!shape(input, ['purpose', 'key', 'nodes', 'configurations', 'readyCapabilityLabels', 'eligibleRoleLabels']) ||
      input.purpose !== 'EXAMPLE_ONLY' || typeof input.key !== 'string' || !isExampleKey(input.key) ||
      !Array.isArray(input.nodes) || input.nodes.length < 1 || input.nodes.length > MAX_EXAMPLE_NODES ||
      !Array.isArray(input.configurations) || input.configurations.length > MAX_EXAMPLE_NODES) {
    return exampleResult('INVALID_INPUT');
  }
  const eligible = roles(input.eligibleRoleLabels);
  const ready = distinctStrings(input.readyCapabilityLabels, MAX_EXAMPLE_NODES, isExampleCapability);
  if (eligible === null || ready === null) return exampleResult('INVALID_INPUT');

  const graph = new Map<string, ExampleNode>();
  const allCapabilities = new Set<string>();
  for (const node of input.nodes) {
    if (!shape(node, ['key', 'implemented', 'dependencies', 'capabilities']) ||
        typeof node.key !== 'string' || !isExampleKey(node.key) || typeof node.implemented !== 'boolean' ||
        graph.has(node.key)) return exampleResult('INVALID_GRAPH');
    const dependencies = distinctStrings(node.dependencies, MAX_EXAMPLE_NODES, isExampleKey);
    const capabilities = distinctStrings(node.capabilities, MAX_EXAMPLE_NODES, isExampleCapability);
    if (dependencies === null || capabilities === null) return exampleResult('INVALID_GRAPH');
    for (const label of capabilities) allCapabilities.add(label);
    graph.set(node.key, { implemented: node.implemented, dependencies, capabilities });
  }
  if (!graph.has(input.key)) return exampleResult('UNKNOWN_KEY');
  if ([...graph.values()].some(node => node.dependencies.some(dependency => !graph.has(dependency))) ||
      ready.some(label => !allCapabilities.has(label))) return exampleResult('INVALID_GRAPH');

  const policies = new Map<string, ExamplePolicy>();
  for (const policy of input.configurations) {
    if (!shape(policy, ['key', 'state', 'roleLabels']) || typeof policy.key !== 'string' ||
        !graph.has(policy.key) || policies.has(policy.key) || !isState(policy.state)) {
      return exampleResult('INVALID_INPUT');
    }
    const labels = roles(policy.roleLabels);
    if (labels === null) return exampleResult('INVALID_INPUT');
    policies.set(policy.key, { state: policy.state, roleLabels: labels });
  }

  // Reject any malformed cycle in the example graph, including unrelated branches.
  const visiting = new Set<string>(), checked = new Set<string>();
  function cycle(key: string): boolean {
    if (visiting.has(key)) return true;
    if (checked.has(key)) return false;
    const node = graph.get(key);
    if (!node) return true; // already validated, fail closed
    visiting.add(key);
    if (node.dependencies.some(cycle)) return true;
    visiting.delete(key);
    checked.add(key);
    return false;
  }
  if ([...graph.keys()].some(cycle)) return exampleResult('CYCLE');

  const memo = new Map<string, ExampleFeatureResult>();
  function evaluate(key: string): ExampleFeatureResult {
    const existing = memo.get(key);
    if (existing) return existing;
    const result = evaluateNode(key);
    memo.set(key, result);
    return result;
  }
  function evaluateNode(key: string): ExampleFeatureResult {
    const node = graph.get(key);
    if (!node) return exampleResult('INVALID_GRAPH');
    if (!node.implemented) return exampleResult('NOT_IMPLEMENTED');
    const policy = policies.get(key);
    if (!policy) return exampleResult('MISSING_CONFIG');
    if (policy.state !== 'ENABLED') return exampleResult(policy.state);
    if (node.capabilities.some(label => !ready?.includes(label))) return exampleResult('DEPENDENCY_NOT_READY');
    let intersection = eligible?.filter(role => policy.roleLabels.includes(role)) ?? [];
    if (intersection.length === 0) return exampleResult('ROLE_INTERSECTION_EMPTY');
    for (const dependency of node.dependencies) {
      const candidate = evaluate(dependency);
      if (candidate.disposition !== 'EXAMPLE_NEW_ENTRY_CANDIDATE') return exampleResult('DEPENDENCY_NOT_READY');
      // Example intersection: never combine different roles across prerequisite
      // nodes. This is NOT a real scoped role grant or a field projection.
      intersection = intersection.filter(role => candidate.candidateRoleLabels.includes(role));
      if (intersection.length === 0) return exampleResult('ROLE_INTERSECTION_EMPTY');
    }
    return exampleResult('EXAMPLE_NEW_ENTRY_CANDIDATE', intersection);
  }
  return evaluate(input.key);
}
