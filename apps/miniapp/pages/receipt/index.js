const { request } = require("../../lib/api"),
  { uuid, pretty, qty, requestKey, finish } = require("../../lib/sign-tools");
const reasons = [
  "DAMAGED_PACKAGING",
  "TEMPERATURE_OR_CONDITION",
  "EXPIRED",
  "LABEL_OR_EVIDENCE_MISSING",
  "MANUFACTURER_VARIATION",
  "OTHER_REJECTION",
];
function net(a, b) {
  const size = Math.max(a.length, b.length);
  a = a.padStart(size, "0");
  b = b.padStart(size, "0");
  let borrow = 0,
    t = "";
  for (let i = size - 1; i >= 0; i--) {
    let n = Number(a[i]) - borrow - Number(b[i]);
    borrow = n < 0 ? 1 : 0;
    t = String(n + 10 * borrow) + t;
  }
  if (borrow) throw Error("拒收不能超过实到。");
  return t.replace(/^0+(?=[0-9])/, "");
}
const blank = () => ({
  arrived: "",
  refused: "0",
  rejectReason: "",
  batch: "",
  production: "",
  end: "",
  boundary: "",
  inspection: "",
  inspectionV: "",
  certificate: "",
  certificateV: "",
  makerMatched: false,
});
Page({
  data: {
    pid: "",
    wid: "",
    shops: [],
    sources: [],
    moreWh: false,
    morePo: false,
    po: null,
    lines: [],
    line: null,
    form: blank(),
    receipt: null,
    busy: false,
    ack: "",
    error: "",
    checked: false,
    reasons: [
      "包装破损",
      "温度或品质异常",
      "过期",
      "标签或凭证缺失",
      "厂家不符",
      "其他实际拒收原因",
    ],
    reasonIndex: -1,
    boundaries: ["当日到期可用（含当日）", "截止日不含当日"],
    boundaryIndex: -1,
  },
  onLoad(q) {
    this.alive = uuid(q.projectId);
    if (!this.alive) {
      this.setData({ error: "无有效授权项目" });
      return;
    }
    this.setData({ pid: q.projectId });
  },
  onUnload() {
    this.alive = false;
  },
  onShow() {
    if (!getApp().globalData.token)
      return wx.reLaunch({ url: "/pages/login/index" });
    if (this.alive) {
      this.setData({
        wid: "",
        shops: [],
        sources: [],
        po: null,
        line: null,
        lines: [],
        receipt: null,
        ack: "",
        checked: false,
      });
      return this.whs();
    }
  },
  url() {
    return (
      "/api/v1/core/projects/" + this.data.pid + "/warehouses/" + this.data.wid
    );
  },
  async run(fn) {
    if (!this.alive || this.data.busy) return;
    this.setData({ busy: true, error: "" });
    try {
      await fn();
    } catch (e) {
      if (this.alive) this.setData({ error: e.message });
    } finally {
      if (this.alive) this.setData({ busy: false });
    }
  },
  async page(path, list, key, append) {
    const prev = append ? list : [];
    const d = await request(
      path +
        "?limit=25" +
        (prev.length
          ? "&after=" + encodeURIComponent(prev[prev.length - 1][key])
          : ""),
    );
    if (
      !Array.isArray(d.items) ||
      !/^\d+$/.test(d.total) ||
      d.items.some((r) => !uuid(r[key]))
    )
      throw Error("授权来源未能核实。");
    const result = prev.concat(d.items);
    return {
      result,
      more: d.items.length === 25 && result.length < Number(d.total),
    };
  },
  whs(append = false) {
    return this.run(async () => {
      const { result, more } = await this.page(
        "/api/v1/core/master/projects/" + this.data.pid + "/warehouses",
        this.data.shops,
        "warehouseId",
        append === true,
      );
      if (this.alive) this.setData({ shops: result, moreWh: more });
    });
  },
  moreStores() {
    return this.whs(true);
  },
  warehouse(e) {
    const v = e.currentTarget.dataset.id;
    if (this.data.busy || !this.data.shops.some((s) => s.warehouseId === v))
      return;
    this.setData({
      wid: v,
      po: null,
      line: null,
      lines: [],
      receipt: null,
      sources: [],
      ack: "",
      checked: false,
    });
    return this.list();
  },
  list(append = false) {
    return this.run(async () => {
      const { result, more } = await this.page(
        this.url() + "/receipt-sources",
        this.data.sources,
        "id",
        append === true,
      );
      if (this.alive) this.setData({ sources: result, morePo: more });
    });
  },
  morePurchase() {
    return this.list(true);
  },
  purchase(e) {
    return this.run(async () => {
      const id = e.currentTarget.dataset.id;
      if (!this.data.sources.some((s) => s.id === id)) return;
      const po = await request(this.url() + "/receipt-sources/" + id);
      if (
        po.poId !== id ||
        !Array.isArray(po.lines) ||
        !po.approvedContentVersion
      )
        throw Error("没有真实的已批准采购来源。");
      if (this.alive)
        this.setData({
          po,
          receipt: null,
          line: null,
          lines: po.lines
            .filter(
              (l) =>
                /^\d+$/.test(l.remainingBaseQtyE3) &&
                l.remainingBaseQtyE3 !== "0",
            )
            .map((l) => ({ ...l, remaining: pretty(l.remainingBaseQtyE3) })),
          ack: "",
          checked: false,
        });
    });
  },
  line(e) {
    const l = this.data.lines.find(
      (v) => v.sourceLineId === e.currentTarget.dataset.id,
    );
    if (!this.data.busy && l)
      this.setData({
        line: l,
        form: blank(),
        reasonIndex: -1,
        boundaryIndex: -1,
        checked: false,
        ack: "",
        receipt: null,
      });
  },
  change(e) {
    const k = e.currentTarget.dataset.key;
    if (
      !this.data.busy &&
      Object.prototype.hasOwnProperty.call(blank(), k) &&
      k !== "makerMatched"
    )
      this.setData({
        form: { ...this.data.form, [k]: String(e.detail.value).trim() },
        checked: false,
      });
  },
  reason(e) {
    const i = Number(e.detail.value);
    if (!this.data.busy && reasons[i])
      this.setData({
        form: { ...this.data.form, rejectReason: reasons[i] },
        checked: false,
        reasonIndex: i,
      });
  },
  boundary(e) {
    const i = Number(e.detail.value);
    if (!this.data.busy && [0, 1].includes(i))
      this.setData({
        form: {
          ...this.data.form,
          boundary: ["INCLUSIVE_DATE", "EXCLUSIVE_DATE"][i],
        },
        checked: false,
        boundaryIndex: i,
      });
  },
  maker(e) {
    if (!this.data.busy)
      this.setData({
        form: {
          ...this.data.form,
          makerMatched: e.detail.value.includes("yes"),
        },
        checked: false,
      });
  },
  confirm(e) {
    if (!this.data.busy)
      this.setData({ checked: e.detail.value.includes("yes") });
  },
  save() {
    return this.run(async () => {
      const d = this.data,
        f = d.form,
        l = d.line;
      if (!d.checked || !d.po || !l)
        throw Error("须核实供应商、商品及逐批实物。");
      const a = qty(f.arrived, l.remainingBaseQtyE3);
      if (a === "0") throw Error("实到量必须大于零。");
      const r = qty(f.refused, a);
      if (r !== "0" && !f.rejectReason) throw Error("拒收时须记录真实原因。");
      if (!!f.end !== !!f.boundary)
        throw Error("标签截止日和含不含当日须同时填写。");
      const reports = [];
      for (const [type, id, v] of [
        ["INSPECTION_REPORT", f.inspection, f.inspectionV],
        ["CONFORMITY_CERTIFICATE", f.certificate, f.certificateV],
      ])
        if (id || v) {
          if (!uuid(id) || !/^([1-9]\d*)$/.test(v))
            throw Error("报告须用有效原档案编号和版本。");
          reports.push({ type, recordId: id, version: v });
        }
      const body = {
        poId: d.po.poId,
        expectedApprovedContentVersion: d.po.approvedContentVersion,
        observedSupplierId: d.po.supplierId,
        splits: [
          {
            sourceLineId: l.sourceLineId,
            observedSkuId: l.skuId,
            baseUnitId: l.baseUnitId,
            baseUnitVersion: l.baseUnitVersion,
            arrivedBaseQtyE3: a,
            immediateRejectedBaseQtyE3: r,
            temporaryCustodyBaseQtyE3: net(a, r),
            rejectionReason: r === "0" ? null : f.rejectReason,
            actualManufacturerId: f.makerMatched
              ? l.expectedManufacturerId
              : null,
            batchNo: f.batch || null,
            productionDate: f.production || null,
            endDate: f.end || null,
            endBoundary: f.boundary || null,
            reports,
          },
        ],
      };
      const { slot, key } = await requestKey(
        getApp().globalData.identity?.userId,
        d.pid,
        d.wid,
        d.po.poId,
        "arrival",
      );
      const x = await request(this.url() + "/receipts", {
        method: "POST",
        data: body,
        key,
      });
      if (!uuid(x.id) || !x.requestId) throw Error("回执未知，不更换请求号。");
      finish(slot, key);
      if (this.alive) {
        this.setData({
          line: null,
          receipt: x,
          checked: false,
          ack: "暂收草稿已登记 " + x.id + "，未送审、未入库、未认证可售。",
        });
      }
    });
  },
  submit() {
    return this.run(async () => {
      const d = this.data;
      if (!d.checked || !d.receipt) return;
      const s = await request(this.url() + "/receipts/" + d.receipt.id);
      if (s.id !== d.receipt.id || s.status !== "DRAFT")
        throw Error("单据已变化，请到原单核对。");
      const { slot, key } = await requestKey(
        getApp().globalData.identity?.userId,
        d.pid,
        d.wid,
        s.id,
        "arrival",
      );
      const x = await request(this.url() + "/receipts/" + s.id + "/submit", {
        method: "POST",
        key,
        data: { expectedVersion: s.headerVersion },
      });
      if (x.id !== s.id || !x.requestId) throw Error("未取得送审回执。");
      finish(slot, key);
      if (this.alive)
        this.setData({
          receipt: null,
          checked: false,
          ack: "实际到货单 " + s.id + " 已送独立审核，尚非可售库存。",
        });
    });
  },
});
