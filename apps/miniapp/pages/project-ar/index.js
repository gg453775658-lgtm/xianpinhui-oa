const { request } = require("../../lib/api");
function amount(v) {
  if (typeof v !== "string" || !/^\d+$/.test(v)) return "—";
  const s = v.padStart(3, "0");
  return s.slice(0, -2) + "." + s.slice(-2) + " 元";
}
Page({
  data: {
    pid: "",
    list: [],
    busy: false,
    error: "",
    more: false,
    cursor: "",
    total: "0",
  },
  onLoad(q) {
    const pid = q.projectId || "";
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(pid)) {
      this.setData({ error: "项目编号无效。" });
      return;
    }
    this.alive = true;
    this.setData({ pid });
  },
  onShow() {
    if (!getApp().globalData.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    if (this.data.pid) return this.read(false);
  },
  onUnload() {
    this.alive = false;
  },
  async read(append = false) {
    if (!this.alive || !this.data.pid || this.data.busy) return;
    const cursor = append === true ? this.data.cursor : "";
    this.setData({
      busy: true,
      error: "",
      ...(cursor ? {} : { list: [], more: false, cursor: "" }),
    });
    try {
      const d = await request(
        "/api/v1/core/projects/" +
          this.data.pid +
          "/receivables?limit=25" +
          (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
      );
      if (!this.alive) return;
      if (!Array.isArray(d.items) || !/^\d+$/.test(d.total))
        throw Error("应收明细不可用。");
      const items = d.items.map((r) => ({
        id: r.id,
        original: amount(r.originalGrossCents),
        outstanding: amount(r.outstandingCents),
        date: r.actualReceiptDate || "—",
        status: r.status === "OPEN" ? "待核销" : String(r.status || "—"),
      }));
      const list = cursor ? this.data.list.concat(items) : items;
      this.setData({
        list,
        cursor: items.length ? items[items.length - 1].id : "",
        total: d.total,
        more: items.length === 25 && list.length < Number(d.total),
      });
    } catch (e) {
      if (this.alive) this.setData({ error: e.message });
    } finally {
      if (this.alive) this.setData({ busy: false });
    }
  },
  next() {
    return this.read(true);
  },
});
