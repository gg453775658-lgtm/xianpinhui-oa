const { request } = require("../../lib/api"),
  { qty, pretty, uuid, requestKey, finish } = require("../../lib/sign-tools");
Page({
  data: {
    mode: "signature",
    pid: "",
    wid: "",
    warehouses: [],
    list: [],
    moreW: false,
    more: false,
    busy: false,
    error: "",
    ack: "",
    detail: null,
    lines: [],
    date: "",
    proof: "",
    checked: false,
  },
  onLoad(q) {
    if (!uuid(q.projectId)) {
      this.setData({ error: "项目编号无效。" });
      return;
    }
    this.alive = true;
    this.focus=q.mode!=="dispatch"&&uuid(q.warehouseId)&&uuid(q.dispatchId)?{wid:q.warehouseId,id:q.dispatchId}:null;
    this.setData({
      pid: q.projectId,
      mode: q.mode === "dispatch" ? "dispatch" : "signature",
    });
    if (typeof wx.setNavigationBarTitle === "function")
      wx.setNavigationBarTitle({
        title: q.mode === "dispatch" ? "拣货实发" : "基础签收凭据",
      });
  },
  onUnload() {
    this.alive = false;
  },
  async onShow() {
    if (!getApp().globalData.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (this.alive) {
      this.setData({
        detail: null,
        lines: [],
        list: [],
        warehouses: [],
        moreW: false,
        more: false,
        wid: "",
        checked: false,
        ack: "",
      });
      await this.warehouses();
      if(this.focus&&this.alive){const f=this.focus;this.focus=null;this.setData({wid:f.wid});await this.run(async()=>{await this.loadDetail(f.id);if(this.alive&&this.data.detail?.id===f.id)this.setData({list:[{...this.data.detail,remain:pretty(this.data.detail.unresolvedBaseQtyE3??this.data.detail.remainingInTransitBaseQtyE3)}]});});}
    }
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
  isDispatch() {
    return this.data.mode === "dispatch";
  },
  endpoint() {
    return (
      "/api/v1/core/projects/" + this.data.pid + "/warehouses/" + this.data.wid
    );
  },
  async page(path, rows, key, append) {
    const cursor = append && rows.length ? rows[rows.length - 1][key] : "";
    const d = await request(
      path +
        "?limit=25" +
        (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
    );
    if (
      !Array.isArray(d.items) ||
      !/^\d+$/.test(d.total) ||
      d.items.some((i) => !uuid(i[key]))
    )
      throw Error("范围或分页内容不完整。");
    const all = append ? rows.concat(d.items) : d.items;
    return { all, more: d.items.length === 25 && all.length < Number(d.total) };
  },
  warehouses(append = false) {
    return this.run(async () => {
      const d = await this.page(
        "/api/v1/core/master/projects/" + this.data.pid + "/warehouses",
        this.data.warehouses,
        "warehouseId",
        append === true,
      );
      if (this.alive) this.setData({ warehouses: d.all, moreW: d.more });
    });
  },
  moreWarehouses() {
    return this.warehouses(true);
  },
  chooseWarehouse(e) {
    const id = e.currentTarget.dataset.id;
    if (
      this.data.busy ||
      !this.data.warehouses.some((w) => w.warehouseId === id)
    )
      return;
    this.setData({
      wid: id,
      list: [],
      detail: null,
      lines: [],
      more: false,
      ack: "",
    });
    return this.sources();
  },
  sources(append = false) {
    return this.run(async () => {
      if (!this.data.wid) return;
      const d = await this.page(
        this.endpoint() +
          (this.isDispatch() ? "/dispatch-sources" : "/signature-sources"),
        this.data.list,
        "id",
        append === true,
      );
      if (this.alive)
        this.setData({
          list: d.all.map((x) => ({
            ...x,
            remain: pretty(
              this.isDispatch()
                ? x.heldBaseQtyE3
                : (x.unresolvedBaseQtyE3 ?? x.remainingInTransitBaseQtyE3),
            ),
          })),
          more: d.more,
        });
    });
  },
  moreSources() {
    return this.sources(true);
  },
  open(e) {
    return this.run(async () => {
      const id = e.currentTarget.dataset.id;
      if (!this.data.list.some((x) => x.id === id)) return;
      await this.loadDetail(id);
    });
  },
  async loadDetail(id){
      if(!uuid(id))throw Error("来源编号无法核验。");
      this.setData({
        detail: null,
        lines: [],
        checked: false,
        proof: "",
        date: "",
        ack: "",
      });
      const d = (
        await request(
          this.endpoint() +
            (this.isDispatch() ? "/dispatch-sources/" : "/signature-sources/") +
            id,
        )
      ).item;
      if (
        !d ||
        d.id !== id ||
        !Array.isArray(d.allocations) ||
        d.allocations.some((l) =>
          this.isDispatch()
            ? !uuid(l.layerId) ||
              !uuid(l.lotId) ||
              !Number.isInteger(l.position)
            : !uuid(l.transitLineId),
        )
      )
        throw Error("在途来源无法核验。");
      if (this.alive)
        this.setData({
          detail: d,
          lines: d.allocations.map((x) => ({
            ...x,
            remaining: pretty(
              this.isDispatch()
                ? x.heldBaseQtyE3
                : (x.unresolvedBaseQtyE3 ?? x.remainingInTransitBaseQtyE3),
            ),
            input: "",
          })),
        });
  },
  quantity(e) {
    const i = Number(e.currentTarget.dataset.idx);
    if (this.data.busy || !Number.isInteger(i) || !this.data.lines[i]) return;
    const lines = this.data.lines.map((x, j) =>
      i === j ? { ...x, input: e.detail.value } : x,
    );
    this.setData({ lines, checked: false });
  },
  date(e) {
    if (!this.data.busy) this.setData({ date: e.detail.value, checked: false });
  },
  proof(e) {
    if (!this.data.busy)
      this.setData({ proof: e.detail.value.trim(), checked: false });
  },
  acknowledge(e) {
    if (!this.data.busy)
      this.setData({ checked: e.detail.value.includes("checked") });
  },
  dispatch() {
    return this.run(async () => {
      const d = this.data,
        s = d.detail;
      if (
        !s ||
        !d.checked ||
        s.policyState !== "VALID" ||
        !["HELD", "PARTIALLY_DISPATCHED"].includes(s.status) ||
        !s.reservationVersion ||
        !s.dispatchVersion
      )
        throw Error("未确认实际拣货，或库存来源状态已变化。");
      const parts = d.lines
        .map((l) => ({
          position: l.position,
          lotId: l.lotId,
          layerId: l.layerId,
          baseQtyE3: qty(l.input, l.heldBaseQtyE3),
        }))
        .filter((l) => l.baseQtyE3 !== "0");
      if (!parts.length) throw Error("请输入按实际库存层拣出的数量。");
      // Avoid float/BigInt dependency in older native runtimes; quantity of the whole dispatch capped at signed 64-bit.
      let total = "0";
      for (const x of parts) {
        const a = total.padStart(20, "0"),
          b = x.baseQtyE3.padStart(20, "0");
        let carry = 0,
          v = "";
        for (let j = 19; j >= 0; j--) {
          const n = Number(a[j]) + Number(b[j]) + carry;
          v = String(n % 10) + v;
          carry = Math.floor(n / 10);
        }
        total = v.replace(/^0+(?=\d)/, "");
        if (
          carry ||
          total.length > 19 ||
          (total.length === 19 && total > "9223372036854775807")
        )
          throw Error("实际总量超出系统范围。");
      }
      const { slot, key } = await requestKey(
        getApp().globalData.identity?.userId,
        d.pid,
        d.wid,
        s.id,
        "dispatch",
      );
      const r = await request(
        this.endpoint() + "/reservations/" + s.id + "/dispatch",
        {
          method: "POST",
          key,
          data: {
            expectedReservationVersion: s.reservationVersion,
            expectedDispatchVersion: s.dispatchVersion,
            requestedBaseQtyE3: total,
            pickedAllocations: parts,
          },
        },
      );
      if (!uuid(r.dispatchId) || !r.requestId)
        throw Error("未取得正式发运回执，保留原请求号。");
      finish(slot, key);
      if (this.alive)
        this.setData({
          detail: null,
          lines: [],
          checked: false,
          more: false,
          list: [],
          ack:
            "已按实发量登记发运 " + r.dispatchId + "。在途不等于签收或应收。",
        });
    });
  },
  submit() {
    if (this.isDispatch()) return this.dispatch();
    return this.run(async () => {
      const d = this.data,
        actor = getApp().globalData.identity?.userId;
      if (
        !d.detail ||
        !d.checked ||
        !/^\d{4}-\d{2}-\d{2}$/.test(d.date) ||
        !/^POD-MAN-20\d{2}-(?!000000$)\d{6}$/.test(d.proof)
      )
        throw Error("须核实实际签收日期、人工凭据号和本层数量。");
      const parts = d.lines
        .map((l) => ({
          transitLineId: l.transitLineId,
          acceptedBaseQtyE3: qty(
            l.input,
            l.unresolvedBaseQtyE3 ?? l.remainingInTransitBaseQtyE3,
          ),
        }))
        .filter((l) => l.acceptedBaseQtyE3 !== "0");
      if (!parts.length) throw Error("请输入真实签收量，不自动全签。");
      const { slot, key } = await requestKey(actor, d.pid, d.wid, d.detail.id);
      const r = await request(
        this.endpoint() + "/dispatches/" + d.detail.id + "/signatures",
        {
          method: "POST",
          key,
          data: {
            expectedSettlementVersion: d.detail.dispatchSettlementVersion,
            ...(d.detail.expectedResolutionVersion === undefined
              ? {}
              : {
                  expectedResolutionVersion: d.detail.expectedResolutionVersion,
                }),
            actualReceiptDate: d.date,
            proofKind: "MANUAL_CUSTOMER_ACK",
            proofReference: d.proof,
            acceptedAllocations: parts,
          },
        },
      );
      if (!uuid(r.signatureId) || !r.requestId)
        throw Error("未取得有效回执，保留原请求号。");
      finish(slot, key);
      if (this.alive)
        this.setData({
          detail: null,
          lines: [],
          checked: false,
          more: false,
          list: [],
          ack:
            "服务器已登记签收 " +
            r.signatureId +
            "；尚待老板审核、财务过账，不是收款。",
        });
    });
  },
});
