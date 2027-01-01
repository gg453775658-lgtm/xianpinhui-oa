const { request } = require("../../lib/api");
Page({
  data: { org: "", login: "", pass: "", busy: false, error: "" },
  onShow() {
    if (getApp().globalData.token) wx.reLaunch({ url: "/pages/home/index" });
  },
  edit(e) {
    const k = e.currentTarget.dataset.field;
    if (["org", "login", "pass"].includes(k))
      this.setData({ [k]: e.detail.value });
  },
  async submit() {
    if (this.data.busy) return;
    const { org, login, pass } = this.data;
    if (!org.trim() || !login.trim() || !pass) {
      this.setData({ error: "请填写组织、账号和口令。" });
      return;
    }
    const app = getApp();
    this.setData({ busy: true, error: "" });
    try {
      const r = await request("/api/v1/auth/mini/login", {
        method: "POST",
        data: { orgCode: org.trim(), login: login.trim(), password: pass },
      });
      this.setData({ pass: "" });
      if (typeof r.accessToken !== "string" || !r.accessToken)
        throw Error("未取得有效会话。");
      app.endSession();
      app.globalData.token = r.accessToken;
      const me = await request("/api/v1/auth/mini/me");
      if (!me.userId || !Array.isArray(me.roles))
        throw Error("未能确认员工身份。");
      app.globalData.identity = me;
      wx.reLaunch({ url: "/pages/home/index" });
    } catch (e) {
      app.endSession();
      this.setData({ error: e.message });
    } finally {
      this.setData({ busy: false });
    }
  },
});
