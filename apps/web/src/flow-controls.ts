import { scaled } from "./order-entry";
export type Flow =
  | "post-stock"
  | "hold-source"
  | "hold-review"
  | "dispatch-source"
  | "signature-source"
  | "signature-review";
export interface Selection {
  actualReceiptDate?: string;
  proofReference?: string;
  acceptedBaseQtyE3?: string;
  id?: string;
  userId?: string;
  saleId?: string;
  saleLineId?: string;
  skuId?: string;
  receiptId?: string;
  dispositionId?: string;
  version?: string;
  approvalVersion?: string;
  postedQtyE3?: string;
  remainingQtyE3?: string;
  requestedBaseQtyE3?: string;
  remainingBaseQtyE3?: string;
  unresolvedBaseQtyE3?: string;
  remainingInTransitBaseQtyE3?: string;
  policyVersion?: string;
  policyState?: string;
  status?: string;
  target?: string;
  makerId?: string;
  reviewerId?: string;
  expectedResolutionVersion?: string;
  dispatchSettlementVersion?: string;
  saleContentVersion?: string;
  saleApprovalVersion?: string;
  reservationVersion?: string;
  dispatchVersion?: string;
  heldBaseQtyE3?: string;
  allocations?: Allocation[];
}
export interface Allocation {
  acceptedBaseQtyE3?: string;
  position: number;
  layerId?: string;
  lotId?: string;
  heldBaseQtyE3?: string;
  transitLineId?: string;
  unresolvedBaseQtyE3?: string;
  remainingInTransitBaseQtyE3?: string;
}
export const flowDefs: Record<
  Flow,
  { label: string; path: string; roles: string[] }
> = {
  "post-stock": {
    label: "正式入库",
    path: "goods-receipt-sources",
    roles: ["WAREHOUSE"],
  },
  "hold-source": {
    label: "销售预占申请",
    path: "reservation-sources",
    roles: ["SALESPERSON"],
  },
  "hold-review": {
    label: "预占确认",
    path: "reservations",
    roles: ["WAREHOUSE"],
  },
  "dispatch-source": {
    label: "实物发运",
    path: "dispatch-sources",
    roles: ["WAREHOUSE"],
  },
  "signature-source": {
    label: "登记实际签收",
    path: "signature-sources",
    roles: ["WAREHOUSE", "SALESPERSON"],
  },
  "signature-review": {
    label: "签收独立审核／财务入账",
    path: "signatures",
    roles: ["OWNER", "FINANCE"],
  },
};
export interface Fields {
  qty: string;
  date: string;
  proof: string;
  confirmed: boolean;
  per: Record<string, string>;
}
export interface Preview {
  canPost?: boolean;
  grossCents?: string;
  taxCents?: string;
  netCents?: string;
  costCents?: string;
  status?: string;
  expectedVersion?: string;
  expectedSettlementVersion?: string;
  expectedResolutionVersion?: string;
  expectedSaleRecognitionVersion?: string;
}
function isPositive(v?: string) {
  return typeof v === "string" && /^\d+$/.test(v) && BigInt(v) > 0n;
}
export function idOf(x: Selection) {
  return x.id || x.saleLineId || "";
}
export function available(
  kind: Flow,
  x: Selection,
  roles: string[],
  uid: string,
  preview?: Preview,
): boolean {
  if (!flowDefs[kind].roles.some((r) => roles.includes(r))) return false;
  if (kind === "post-stock") return isPositive(x.remainingQtyE3);
  if (kind === "hold-source")
    return x.policyState === "VALID" && isPositive(x.remainingBaseQtyE3);
  if (kind === "hold-review") return x.status === "PENDING";
  if (kind === "dispatch-source")
    return (
      ["HELD", "PARTIALLY_DISPATCHED"].includes(x.status || "") &&
      x.policyState === "VALID" &&
      isPositive(x.heldBaseQtyE3)
    );
  if (kind === "signature-source")
    return isPositive(x.unresolvedBaseQtyE3 ?? x.remainingInTransitBaseQtyE3);
  return (
    (x.status === "PENDING" && roles.includes("OWNER") && x.makerId !== uid) ||
    (x.status === "APPROVED" &&
      roles.includes("FINANCE") &&
      x.makerId !== uid &&
      x.reviewerId !== uid &&
      preview?.canPost === true)
  );
}
function max(q: string, limit?: string) {
  if (
    limit === undefined ||
    !/^[0-9]+$/.test(limit) ||
    BigInt(q) > BigInt(limit)
  )
    throw Error("超过当前来源剩余数量。");
  return q;
}
function has(v?: string) {
  if (!v) throw Error("来源缺少身份、版本或库存绑定；请刷新。");
  return v;
}
export function flowCommand(kind: Flow, s: Selection, f: Fields, p?: Preview) {
  if (!f.confirmed) throw Error("实际凭据及数量未经人工确认。");
  const id = idOf(s);
  has(id);
  const q = () => scaled(f.qty, 3);
  if (kind === "post-stock")
    return {
      suffix: "/goods-receipts",
      body: {
        dispositionId: id,
        expectedApprovalVersion: has(s.approvalVersion),
        qtyE3: max(q(), s.remainingQtyE3),
        expectedPostedQtyE3: has(s.postedQtyE3),
      },
    };
  if (kind === "hold-source")
    return {
      suffix: "/reservations",
      body: {
        saleId: has(s.saleId),
        saleApprovalVersion: has(s.saleApprovalVersion),
        saleContentVersion: has(s.saleContentVersion),
        saleLineId: id,
        requestedBaseQtyE3: max(q(), s.remainingBaseQtyE3),
        expectedPolicyVersion: has(s.policyVersion),
      },
    };
  if (kind === "hold-review")
    return {
      suffix: "/reservations/" + id + "/confirm",
      body: { expectedVersion: has(s.version) },
    };
  if (kind === "dispatch-source" || kind === "signature-source") {
    const dispatch = kind === "dispatch-source";
    const rows = (s.allocations || [])
      .map((a) => {
        const k = dispatch ? String(a.position) : has(a.transitLineId);
        const input = f.per[k];
        const qty = input ? scaled(input, 3, true) : "0";
        max(
          qty,
          dispatch
            ? a.heldBaseQtyE3
            : (a.unresolvedBaseQtyE3 ?? a.remainingInTransitBaseQtyE3),
        );
        return { a, qty };
      })
      .filter((x) => x.qty !== "0");
    if (!rows.length) throw Error("请输入实际拣出／签收数量，不自动填满。");
    if (dispatch)
      return {
        suffix: "/reservations/" + id + "/dispatch",
        body: {
          expectedReservationVersion: has(s.reservationVersion),
          expectedDispatchVersion: has(s.dispatchVersion),
          requestedBaseQtyE3: String(
            rows.reduce((n, x) => n + BigInt(x.qty), 0n),
          ),
          pickedAllocations: rows.map(({ a, qty }) => ({
            position: a.position,
            lotId: has(a.lotId),
            layerId: has(a.layerId),
            baseQtyE3: qty,
          })),
        },
      };
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(f.date) ||
      !/^POD-MAN-20\d{2}-(?!000000$)\d{6}$/.test(f.proof)
    )
      throw Error("请填写实际签收日期和有效人工签收凭据号。");
    return {
      suffix: "/dispatches/" + id + "/signatures",
      body: {
        expectedSettlementVersion: has(s.dispatchSettlementVersion),
        ...(s.expectedResolutionVersion === undefined
          ? {}
          : { expectedResolutionVersion: has(s.expectedResolutionVersion) }),
        actualReceiptDate: f.date,
        proofKind: "MANUAL_CUSTOMER_ACK",
        proofReference: f.proof,
        acceptedAllocations: rows.map(({ a, qty }) => ({
          transitLineId: has(a.transitLineId),
          acceptedBaseQtyE3: qty,
        })),
      },
    };
  }
  if (s.status === "PENDING")
    return {
      suffix: "/signatures/" + id + "/approve",
      body: { expectedVersion: has(s.version), manualProofReviewed: true },
    };
  if (!p?.canPost) throw Error("财务预览未放行。");
  return {
    suffix: "/signatures/" + id + "/post",
    body: {
      expectedVersion: has(p.expectedVersion),
      expectedSettlementVersion: has(p.expectedSettlementVersion),
      ...(p.expectedResolutionVersion === undefined
        ? {}
        : { expectedResolutionVersion: has(p.expectedResolutionVersion) }),
      expectedSaleRecognitionVersion: has(p.expectedSaleRecognitionVersion),
      manualProofReviewed: true,
    },
  };
}
