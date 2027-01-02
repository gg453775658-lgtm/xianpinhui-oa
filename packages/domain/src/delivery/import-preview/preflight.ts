// Pure example data preflight; callers may display but cannot confirm or post this result.
import { readExampleCsv } from './csv.js';
export const exampleHeaders = {
  order: '外部单号', line: '外部行号', customer: '客户编码', sku: '商品编码', unit: '单位',
  qty: '数量', quoted: '源行金额（元）',
} as const;
export type Headers = Record<keyof typeof exampleHeaders, string>;
type Scope = { companyId: string; projectId: string; warehouseId: string; sourceNamespace: string };
type Mapping = { customer: string; sku: string; unit: string; customerId: string; skuId: string; unitId: string };
// Provide only the authorised snapshot for this scope. It is NOT itself an access check.
export type PreviewContext = {
  scope: Scope; mappings: readonly Mapping[];
  known: readonly { identity: string; digest: string }[];
};
export type CandidateLine = { sourceRow: number; externalLine: string; customer: string; sku: string; unit: string;
  quantity: string; amount: string; qtyE3: string|null; sourceCents: string|null; mapping: Mapping|null; issues: string[] };
const tuple = (...values: unknown[]) => JSON.stringify(values);
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
function scaled(raw: string, digits: number, zero: boolean): string|null {
  if (raw.length > 24 || !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/u.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  if (fraction.length > digits) return null;
  const n = BigInt(whole! + fraction.padEnd(digits, '0'));
  return n > 9223372036854775807n || (!zero && n === 0n) ? null : n.toString();
}
export function prepareExampleImport(bytes: Uint8Array, context: PreviewContext, headerMap: Headers = exampleHeaders) {
  const { companyId, projectId, warehouseId, sourceNamespace } = context.scope;
  if (![companyId, projectId, warehouseId, sourceNamespace].every(x => x && x.trim() === x)) throw new Error('SCOPE_REQUIRED');
  const [head, ...rows] = readExampleCsv(bytes);
  const headers = head!.cells.map(x => x.trim());
  const keys = Object.keys(exampleHeaders) as (keyof Headers)[];
  if (new Set(headers).size !== headers.length || new Set(keys.map(k => headerMap[k])).size !== keys.length) throw new Error('AMBIGUOUS_HEADER');
  const index = new Map(keys.map(k => [k, headers.indexOf(headerMap[k])]));
  if ([...index.values()].some(i => i < 0)) throw new Error('MISSING_HEADER');
  const mapping = new Map<string, Mapping[]>();
  for (const m of context.mappings) {
    const key = tuple(m.customer, m.sku, m.unit), list = mapping.get(key) ?? [];
    list.push(m); mapping.set(key, list);
  }
  const groups = new Map<string, CandidateLine[]>(), unassigned: number[] = [];
  for (const row of rows) {
    if (row.cells.length !== headers.length) throw new Error('WRONG_COLUMN_COUNT: ' + row.row);
    const val = (key: keyof Headers) => row.cells[index.get(key)!]!.trim();
    const id = val('order');
    if (!id) { unassigned.push(row.row); continue; }
    const customer = val('customer'), sku = val('sku'), unit = val('unit'), quantity = val('qty'), amount = val('quoted');
    const options = mapping.get(tuple(customer, sku, unit)) ?? [];
    const match = options.length === 1 ? options[0]! : null;
    const qtyE3 = scaled(quantity, 3, false), sourceCents = amount === '' ? null : scaled(amount, 2, true);
    const issues: string[] = [];
    if (!val('line')) issues.push('MISSING_LINE_ID');
    if (!customer || !sku || !unit || !match || !match.customerId || !match.skuId || !match.unitId) issues.push(options.length > 1 ? 'AMBIGUOUS_MAPPING' : 'MISSING_MAPPING');
    if (qtyE3 === null) issues.push('INVALID_QUANTITY');
    if (amount !== '' && sourceCents === null) issues.push('INVALID_SOURCE_AMOUNT');
    const lines = groups.get(id) ?? [];
    lines.push({ sourceRow: row.row, externalLine: val('line'), customer, sku, unit, quantity, amount, qtyE3, sourceCents, mapping: match, issues });
    groups.set(id, lines);
  }
  const orders = [...groups].map(([externalOrder, lines]) => {
    const ids = new Set(lines.map(l => l.externalLine)), customers = new Set(lines.map(l => l.customer));
    const issues: string[] = [];
    if (ids.size !== lines.length) issues.push('REPEATED_LINE_ID');
    if (customers.size !== 1 || new Set(lines.map(l => l.mapping?.customerId)).size !== 1) issues.push('CUSTOMER_CONFLICT');
    if (unassigned.length) issues.push('UNASSIGNED_ROWS_IN_FILE');
    const identityInput = tuple('example-import-v1', companyId, projectId, warehouseId, sourceNamespace, externalOrder);
    const canonical = lines.map(l => tuple(l.externalLine, l.customer, l.sku, l.unit, l.qtyE3 ?? l.quantity, l.sourceCents ?? l.amount)).sort(compare);
    return { externalOrder, identityInput, digestInput: tuple(canonical), lines, issues,
      sourceTotalCents: lines.every(l => l.sourceCents !== null) ? lines.reduce((s,l) => s + BigInt(l.sourceCents!), 0n).toString() : null };
  });
  return { label: '[示例]' as const, phase: 'PREVIEW_ONLY' as const, unassignedRows: unassigned, orders };
}

export type Prepared = ReturnType<typeof prepareExampleImport>;
type Order = Prepared['orders'][number];
export function resolveOrder(order: Order, identity: string, digest: string, context: PreviewContext) {
  const earlier = context.known.filter(previous => previous.identity === identity);
  const status = order.issues.length || order.lines.some(l => l.issues.length) ? 'BLOCKED' :
    earlier.some(previous => previous.digest === digest) ? 'SEEN_VERSION' : earlier.length ? 'CHANGED_SOURCE' : 'NEW_CANDIDATE';
  return { externalOrder: order.externalOrder, identity, digest, lines: order.lines, issues: order.issues, status,
    sourceTotalCents: order.sourceTotalCents };
}
