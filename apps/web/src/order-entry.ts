export interface Pick {
  id: string;
  name?: string;
  code?: string;
  unitVersion?: string;
  skuId?: string;
  unitId?: string;
}
export interface InputRow {
  key: string;
  skuId: string;
  unitId: string;
  version: string;
  quantity: string;
  price: string;
  rate: string;
  manufacturerId: string;
}
export type Mode = "purchase" | "sales";
export function scaled(raw: string, places: number, allowZero = false): string {
  const s = String(raw).trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s))
    throw Error("请输入非负十进制数，不接受负数、逗号和科学计数。");
  const [i, f = ""] = s.split(".");
  if (f.length > places) throw Error("小数位过多，请核对数量、单价或税率。");
  const n = BigInt(i + f.padEnd(places, "0"));
  if (n > 9223372036854775807n || (!allowZero && n === 0n))
    throw Error("数量或金额为零或超出范围。");
  return String(n);
}
export function buildOrderRows(mode: Mode, lines: InputRow[]) {
  if (!lines.length || lines.length > 200)
    throw Error("明细须为 1 至 200 行。");
  return lines.map((r) => {
    if (!r.skuId || !r.unitId || !r.version)
      throw Error("请选择真实商品及当前单位版本。");
    const taxRateBps = scaled(r.rate, 2, true);
    if (BigInt(taxRateBps) > 10000n) throw Error("税率不能超过 100%。");
    return {
      skuId: r.skuId,
      unitId: r.unitId,
      expectedUnitVersion: r.version,
      qtyE3: scaled(r.quantity, 3),
      taxRateBps,
      ...(mode === "purchase"
        ? {
            purchasePriceE4: scaled(r.price, 4),
            ...(r.manufacturerId
              ? { expectedManufacturerId: r.manufacturerId }
              : {}),
          }
        : { salesPriceE4: scaled(r.price, 4) }),
    };
  });
}
export function freshRow(): InputRow {
  return {
    key: crypto.randomUUID(),
    skuId: "",
    unitId: "",
    version: "",
    quantity: "",
    price: "",
    rate: "",
    manufacturerId: "",
  };
}
export function checkBasis(ref: string) {
  if (!/^SO-MAN-20\d{2}-(?!000000$)\d{6}$/.test(ref))
    throw Error("参考号应为 SO-MAN-年份-六位非零流水号。");
  return ref;
}
export async function pageOptions(
  path: string,
  send: (
    p: string,
    o: { signal: AbortSignal },
  ) => Promise<{ items: Pick[]; total: string }>,
  signal: AbortSignal,
) {
  const rows: Pick[] = [];
  let after = "";
  for (;;) {
    const d = await send(
      path +
        "?limit=100" +
        (after ? "&after=" + encodeURIComponent(after) : ""),
      { signal },
    );
    if (!Array.isArray(d.items) || !/^\d+$/.test(d.total))
      throw Error("档案接口返回了异常的分页结果。");
    rows.push(...d.items);
    if (d.items.length < 100 || BigInt(rows.length) >= BigInt(d.total))
      return rows;
    const last = d.items.at(-1)?.id;
    if (!last || last === after) throw Error("档案游标异常。");
    after = last;
  }
}
