import { scaled } from "./order-entry";
export type FinanceKind = "cash" | "allocation" | "invoice" | "match";
export interface FinanceRef {
  id: string;
  name?: string;
  code?: string;
  version?: string;
  status?: string;
  makerId?: string;
  reviewerId?: string;
  reviewCandidate?: boolean;
  postCandidate?: boolean;
  actualDate?: string;
  issueDate?: string;
  direction?: string;
  customerId?: string;
  supplierId?: string;
  partyId?: string;
  projectId?: string;
  invoiceNumber?: string;
  invoiceCode?: string;
  proofReference?: string;
  kind?: string;
  grossCents?: string;
  netCents?: string;
  taxCents?: string;
  costCents?: string;
  totalCents?: string;
  amountCents?: string;
  remainingCents?: string;
  outstandingCents?: string;
  originalGrossCents?: string;
  recordId?: string;
  corrected?: boolean;
  paperKind?: string;
  parts?: FinanceRef[];
  lines?: FinanceRef[];
  projectCount?: number;
  itemId?: string;
  invoiceLineId?: string;
  postingId?: string;
  sourceVersion?: string;
  available?: Amount;
  taxRateBps?: string;
  replayed?: boolean;
}
export interface Amount {
  grossCents: string;
  netCents: string;
  taxCents: string;
}
export const money = (v: string, zero = false) => scaled(v, 2, zero);
export function amountTriplet(net: string, tax: string, gross: string): Amount {
  const n = money(net, true),
    t = money(tax, true),
    g = money(gross);
  if (BigInt(n) + BigInt(t) !== BigInt(g))
    throw Error("未税额＋税额必须与票面含税额相等。");
  return { grossCents: g, netCents: n, taxCents: t };
}
export const scopes = (pid: string) => {
  const project = "/api/v1/core/projects/" + pid;
  return {
    cash: "/api/v1/core/cash-records",
    allocation: project + "/cash-allocations",
    invoice: "/api/v1/core/invoice-records",
    match: project + "/invoice-matches",
    ar: project + "/receivables",
    ap: project + "/payables",
    parts: project + "/cash-parts",
    tickets: project + "/invoices",
    ledger: project + "/ledger-summary",
    sources: project + "/invoice-sources",
  };
};
export const deskNames: Record<FinanceKind, string> = {
  cash: "收付款原始登记",
  allocation: "资金核销申请",
  invoice: "纸票登记（非税控）",
  match: "发票勾稽申请",
};
export const validId = (x?: string) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
export async function paged(
  path: string,
  opts: { signal: AbortSignal },
  send: (
    p: string,
    o: { signal: AbortSignal },
  ) => Promise<{ items: FinanceRef[]; nextAfter?: string; total?: string }>,
  after = "",
) {
  const r = await send(
    path + "?limit=25" + (after ? "&after=" + encodeURIComponent(after) : ""),
    opts,
  );
  if (!Array.isArray(r.items) || !r.items.every((x) => validId(x.id)))
    throw Error("无法核对返回的业务项目。");
  if (r.total === undefined && r.nextAfter === undefined)
    throw Error("缺少授权分页依据。");
  const next =
    typeof r.nextAfter === "string"
      ? r.nextAfter
      : r.total !== undefined && r.items.length === 25
        ? r.items.at(-1)?.id
        : "";
  return { items: r.items, next: next || "" };
}
