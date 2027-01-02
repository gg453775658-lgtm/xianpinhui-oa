import { api } from "./api.js";
import { acquireIntent, completeIntent } from "./intent";
import { scaled } from "./order-entry";
export type Cap = {
  managePrices: boolean;
  proxyDraft: boolean;
  manageAliases: boolean;
  textDraft: boolean;
  imageIntake: boolean;
  fileImport: boolean;
  cloudIntake: false;
};
export const blankCap = (): Cap => ({
  managePrices: false,
  proxyDraft: false,
  manageAliases: false,
  textDraft: false,
  imageIntake: false,
  fileImport: false,
  cloudIntake: false,
});
export type Row = {
  line: number;
  key: string;
  kind: string;
  raw: string;
  choices: {
    aliasId: string;
    aliasVersion: string;
    skuId: string | null;
    unitId: string | null;
  }[];
  action: "" | "KEEP" | "NOTE" | "DROP";
  aliasId: string;
  customerChecked: boolean;
  sku: string;
  unit: string;
  qty: string;
  reason: string;
};
export const row = (n: number): Row => ({
  line: n,
  key: crypto.randomUUID(),
  kind: "MANUAL",
  raw: "",
  choices: [],
  action: "",
  aliasId: "",
  customerChecked: false,
  sku: "",
  unit: "",
  qty: "",
  reason: "",
});
export const readPick = (r: Row) => {
  if (!r.sku || !r.unit) throw Error("请逐项选择实际商品和正式单位。");
  return {
    lineRef: r.key,
    skuId: r.sku,
    unitId: r.unit,
    qtyE3: scaled(r.qty, 3),
  };
};
export function textInput(
  version: string,
  day: string,
  customer: string,
  rows: Row[],
) {
  const picks = rows.filter((r) => r.action === "KEEP").map(readPick);
  if (!picks.length || !day) throw Error("至少保留一个商品，并选择配送日期。");
  const decisions = rows.map((r) => {
    if (!r.action || !r.reason.trim())
      throw Error("第 " + r.line + " 行须选取处置并填写核对依据。");
    const x = r.choices.find((c) => c.aliasId === r.aliasId);
    const aliases = {
      aliasId: x?.aliasId ?? null,
      aliasVersion: x?.aliasVersion ?? null,
    };
    if (r.kind === "CUSTOMER_HINT") {
      if (r.action !== "NOTE" || (!x && !r.customerChecked))
        throw Error("客户行须明确核对本人选择的实际客户。");
      return {
        line: r.line,
        action: "NOTE",
        ...aliases,
        lineRef: null,
        reason: r.reason.trim(),
        ...(!x ? { manualCustomerId: customer } : {}),
      };
    }
    if (r.action === "KEEP" && x && (x.skuId !== r.sku || x.unitId !== r.unit))
      throw Error("别名匹配与实际商品单位不符。");
    return {
      line: r.line,
      action: r.action,
      ...(r.action === "KEEP"
        ? aliases
        : { aliasId: null, aliasVersion: null }),
      lineRef: r.action === "KEEP" ? r.key : null,
      reason: r.reason.trim(),
    };
  });
  return { version, deliveryDate: day, picks, decisions };
}
export async function draftWrite(
  path: string,
  actor: string,
  body: object,
  verify: (x: Record<string, unknown>) => boolean,
) {
  const { slot, key } = await acquireIntent(actor + ":" + path, body);
  try {
    const x = await api(path, { method: "POST", key, body });
    if (!verify(x)) throw Error("接口未给出对应业务回执，请核对后重试原请求。");
    completeIntent(slot, key);
    return x;
  } catch (e) {
    const n = (e as { status?: number }).status;
    if (n && n >= 400 && n < 500) completeIntent(slot, key);
    throw e;
  }
}
