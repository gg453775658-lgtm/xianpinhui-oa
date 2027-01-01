export const roles = {
  OWNER: "老板",
  FINANCE: "财务",
  ADMIN: "行政",
  WAREHOUSE: "仓库",
  PURCHASER: "采购",
  SALESPERSON: "业务员",
};
const all = ["OWNER", "FINANCE", "SALESPERSON", "WAREHOUSE"];
// Display only. Server rechecks every scoped request. Never infer an authorization from successful login.
export const pages = [
  {key:'printing',tag:'WEB-04',title:'送货单软件打印预览',roles:['OWNER','WAREHOUSE','SALESPERSON'],warehouse:true,resource:'dispatches',columns:[]},
  {key:'evidence',tag:'WEB-02',title:'厂家证照与批次报告',roles:['OWNER','PURCHASER','ADMIN'],resource:'evidence-records',columns:[]},
  {
    key: "purchase",
    tag: "WEB-02",
    title: "采购单与验收",
    roles: ["OWNER", "FINANCE", "PURCHASER"],
    resource: "purchase-orders",
    columns: [
      ["docNo", "采购单号"],
      ["status", "状态"],
      ["headerVersion", "单据版本"],
    ],
  },
  {
    key: "arrival",
    tag: "WEB-02",
    title: "实际到货验收",
    roles: ["OWNER", "FINANCE", "WAREHOUSE", "PURCHASER"],
    warehouse: true,
    resource: "receipts",
    columns: [
      ["docNo", "验收单号"],
      ["status", "状态"],
      ["captureDay", "登记日期"],
    ],
  },
  {
    key: "stock",
    tag: "WEB-03",
    title: "批次库存",
    roles: ["OWNER", "FINANCE", "WAREHOUSE"],
    warehouse: true,
    resource: "inventory-layers",
    columns: [
      ["id", "原始库存层"],
      ["lotId", "批次"],
      ["bucket", "质量状态"],
      ["quantityE3", "原始入库量", "e3"],
    ],
  },
  {
    key: "sales",
    tag: "WEB-29",
    title: "手工销售单",
    roles: ["OWNER", "FINANCE", "SALESPERSON"],
    resource: "sales-orders",
    columns: [
      ["docNo", "销售单号"],
      ["status", "状态"],
      ["headerVersion", "版本"],
    ],
  },
  {
    key: "dispatch",
    tag: "WEB-29",
    title: "出库与在途",
    roles: all,
    warehouse: true,
    resource: "dispatches",
    columns: [
      ["dispatchId", "发运单"],
      ["status", "状态"],
      ["dispatchedBaseQtyE3", "已发数量", "e3"],
    ],
  },
  {
    key: "signature",
    tag: "WEB-29",
    title: "签收记录",
    roles: all,
    warehouse: true,
    resource: "signatures",
    columns: [
      ["id", "签收单"],
      ["status", "状态"],
      ["actualReceiptDate", "签收日期"],
    ],
  },
  {
    key: "reject",
    tag: "WEB-31",
    title: "拒收与实际返仓",
    roles: [...all],
    warehouse: true,
    resource: "refusals",
    columns: [],
  },
  {
    key: "signed",
    tag: "WEB-32",
    title: "已签退货红冲",
    roles: [...all],
    warehouse: true,
    resource: "signed-returns",
    columns: [],
  },
  {
    key: "finance",
    tag: "WEB-05",
    title: "收付核销与发票勾稽",
    roles: ["OWNER", "FINANCE"],
    resource: "receivables",
    columns: [],
  },
  {
    key: "ledger",
    tag: "WEB-06",
    title: "项目独立账册",
    roles: ["OWNER", "FINANCE"],
    resource: "ledger-summary",
    columns: [],
  },
  {
    key: "ar",
    tag: "WEB-05",
    title: "项目应收",
    roles: ["OWNER", "FINANCE", "SALESPERSON"],
    resource: "receivables",
    columns: [
      ["id", "应收记录"],
      ["originalGrossCents", "原含税金额", "cents"],
      ["actualReceiptDate", "签收日期"],
    ],
  },
];
export function scopePath(page, p, w = "") {
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (!uuid.test(p) || (page.warehouse && !uuid.test(w)))
    throw new Error("Invalid scope");
  return (
    "/api/v1/core/projects/" +
    p +
    (page.warehouse ? "/warehouses/" + w : "") +
    "/" +
    page.resource
  );
}
