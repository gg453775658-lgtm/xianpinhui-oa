import { scaled } from "./order-entry";
export type Tab =
  | "refusals"
  | "refusal-sources"
  | "rejected-return-sources"
  | "rejected-returns"
  | "signed-returns"
  | "signed-return-sources";
export const tabs: Record<Tab, string> = {
  refusals: "拒收登记与确认",
  "refusal-sources": "登记拒收",
  "rejected-return-sources": "登记实际返仓",
  "rejected-returns": "返仓验收与隔离过账",
  "signed-returns": "退货红冲与凭证",
  "signed-return-sources": "登记退货或价值更正",
};
export const reasonLabels = {
  QUANTITY_DISAGREEMENT: "数目不符",
  PACKAGE_DAMAGE: "包装损坏",
  QUALITY_EXCEPTION: "品质异常",
  EXPIRY_EXCEEDED: "超效期",
  CUSTOMER_REFUSES: "客户拒收",
  OTHER_REVIEW: "其他待核",
};
export const kinds = {
  PHYSICAL_RETURN: "实际退货",
  VALUE_CORRECTION: "仅价值更正（无实物）",
};
export interface RevLine {
  transitLineId: string;
  lotId: string;
  refusalLineId?: string;
  unresolvedBaseQtyE3?: string;
  remainingReturnBaseQtyE3?: string;
  receivedBaseQtyE3?: string;
  refusedBaseQtyE3?: string;
  returnedBaseQtyE3?: string;
  costCents?: string;
  returnedLayerId?: string;
}
export interface Rev {
  id: string;
  dispatchId?: string;
  saleId?: string;
  customerId?: string;
  signatureId?: string;
  refusalId?: string;
  status?: string;
  kind?: string;
  actualDate?: string;
  actualReturnDate?: string;
  actualRefusalDate?: string;
  proofReference?: string;
  returnProofReference?: string;
  version?: string;
  correctionVersion?: string;
  dispatchSettlementVersion?: string;
  expectedSettlementVersion?: string;
  expectedResolutionVersion?: string;
  unresolvedBaseQtyE3?: string;
  refusedBaseQtyE3?: string;
  receivedBaseQtyE3?: string;
  remainingReturnBaseQtyE3?: string;
  returnStatus?: string;
  workflowState?: string;
  canPost?: boolean;
  canConfirm?: boolean;
  qualityState?: string;
  isSellable?: boolean;
  grossCents?: string;
  netCents?: string;
  taxCents?: string;
  costCents?: string;
  recognizedNetCents?: string;
  postingId?: string;
  allocations?: RevLine[];
}
export interface RevInput {
  date: string;
  kind: keyof typeof kinds | "";
  proof: string;
  checked: boolean;
  rows: Record<string, { qty: string; reason: string }>;
}
export const isSource = (t: Tab) => t.endsWith("-sources");
const need = (v?: string) => {
  if (!v) throw Error("原单未返回必需的版本或编号，请刷新。");
  return v;
};
export const isMoney = (r: string[]) =>
  r.includes("OWNER") || r.includes("FINANCE");
export function commands(t: Tab, s: Rev, r: string[], kind: string) {
  if (isSource(t)) {
    if (t === "refusal-sources")
      return r.some((x) => x === "WAREHOUSE" || x === "SALESPERSON")
        ? ["request"]
        : [];
    if (t === "rejected-return-sources")
      return r.includes("WAREHOUSE") ? ["request"] : [];
    return (kind === "PHYSICAL_RETURN" && r.includes("WAREHOUSE")) ||
      (kind === "VALUE_CORRECTION" && r.includes("FINANCE"))
      ? ["request"]
      : [];
  }
  if (t === "signed-returns") {
    if (s.status === "PENDING" && r.includes("OWNER")) return ["approve"];
    if (s.status === "APPROVED" && r.includes("FINANCE")) return ["post"];
    return [];
  }
  if (s.canConfirm && r.includes("OWNER"))
    return [t === "refusals" ? "confirm" : "approve"];
  if (t === "rejected-returns" && s.canPost && r.includes("WAREHOUSE"))
    return ["post"];
  return [];
}
export function reverseCommand(
  t: Tab,
  op: string,
  s: Rev,
  f: RevInput,
  r: string[],
) {
  if (!f.checked || !commands(t, s, r, f.kind).includes(op))
    throw Error("本人未复核，或当前角色／状态不可执行。");
  if (!isSource(t)) {
    const v = need(s.version);
    return {
      path: "/" + t + "/" + s.id + "/" + op,
      body: {
        expectedVersion: v,
        manualProofReviewed: true,
        ...(op === "post"
          ? t === "signed-returns"
            ? { expectedCorrectionVersion: need(s.correctionVersion) }
            : {
                expectedSettlementVersion: need(s.dispatchSettlementVersion),
                expectedResolutionVersion: need(s.expectedResolutionVersion),
              }
          : {}),
      },
    };
  }
  const isRef = t === "refusal-sources",
    isRet = t === "rejected-return-sources",
    isRed = t === "signed-return-sources";
  const prefix = isRef
    ? "POD"
    : isRet
      ? "RTR"
      : f.kind === "PHYSICAL_RETURN"
        ? "SRET"
        : "COR";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(f.date) ||
    !new RegExp("^" + prefix + "-MAN-20\\d{2}-(?!000000$)\\d{6}$").test(f.proof)
  )
    throw Error("日期或人工凭据号不符合当前业务类型。");
  const lines = (s.allocations || [])
    .filter((x) => !!f.rows[x.transitLineId]?.qty)
    .map((l) => {
      const q = scaled(f.rows[l.transitLineId].qty, 3, true),
        max = isRef ? l.unresolvedBaseQtyE3 : l.remainingReturnBaseQtyE3;
      if (!max || !/^\d+$/.test(max) || BigInt(q) > BigInt(max))
        throw Error("实际数量超过本来源可处理余量；停止操作。");
      return { l, q, reason: f.rows[l.transitLineId].reason };
    })
    .filter((x) => x.q !== "0");
  if ((!isRed || f.kind === "PHYSICAL_RETURN") && !lines.length)
    throw Error("请按原分层填写实际数量，不默认全部处理。");
  if (isRed) {
    if (f.kind === "VALUE_CORRECTION" && lines.length)
      throw Error("价值更正不得带入任何实物数量。");
    return {
      path: "/signatures/" + s.id + "/signed-returns",
      body: {
        kind: f.kind,
        actualDate: f.date,
        proofReference: f.proof,
        expectedCorrectionVersion: need(s.correctionVersion),
        ...(f.kind === "PHYSICAL_RETURN"
          ? {
              receivedAllocations: lines.map(({ l, q }) => ({
                transitLineId: l.transitLineId,
                lotId: need(l.lotId),
                returnedBaseQtyE3: q,
              })),
            }
          : {}),
      },
    };
  }
  const versions = {
    expectedSettlementVersion: need(s.dispatchSettlementVersion),
    expectedResolutionVersion: need(s.expectedResolutionVersion),
  };
  if (isRef)
    return {
      path: "/dispatches/" + s.id + "/refusals",
      body: {
        actualRefusalDate: f.date,
        proofKind: "MANUAL_CUSTOMER_REFUSAL",
        proofReference: f.proof,
        ...versions,
        rejectedAllocations: lines.map(({ l, q, reason }) => {
          if (!Object.hasOwn(reasonLabels, reason))
            throw Error("请逐行核实拒收原因。");
          return {
            transitLineId: l.transitLineId,
            rejectedBaseQtyE3: q,
            reason,
          };
        }),
      },
    };
  return {
    path: "/refusals/" + s.id + "/returns",
    body: {
      actualReturnDate: f.date,
      returnProofReference: f.proof,
      ...versions,
      receivedAllocations: lines.map(({ l, q }) => ({
        refusalLineId: need(l.refusalLineId),
        lotId: need(l.lotId),
        returnedBaseQtyE3: q,
      })),
    },
  };
}
