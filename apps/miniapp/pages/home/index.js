const { request } = require("../../lib/api");
const names = {
  OWNER: "老板",
  FINANCE: "财务",
  ADMIN: "行政",
  WAREHOUSE: "仓库",
  PURCHASER: "采购",
  SALESPERSON: "业务员",
};
Page({
  data: {
    role: "",
    projects: [],
    cursor: "",
    allowProjects: false,
    allowAR: false,
    allowSign: false,
    allowDispatch: false,
    more: false,
    total: "0",
    loading: false,
    signingOut: false,
    error: "",
  },
  onLoad() {
    this.alive = true;
  },
  onUnload() {
    this.alive = false;
  },
  async onShow() {
    if (!getApp().globalData.token) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    try {
      const me = await request("/api/v1/auth/mini/me");
      if (!this.alive) return;
      const allowProjects = me.roles.some((r) =>
        ["OWNER", "FINANCE", "WAREHOUSE", "SALESPERSON", "PURCHASER"].includes(
          r,
        ),
      );
      this.setData({
        role: me.roles.map((r) => names[r] || "内部员工").join(" / "),
        allowProjects,
        allowPickTasks:false, allowInternalTrips:false,
        allowCount: me.roles.some(r=>['OWNER','FINANCE','WAREHOUSE'].includes(r)),
        allowRecheck: me.roles.some(r=>['OWNER','ADMIN','WAREHOUSE'].includes(r)),
        allowDispatch: me.roles.includes("WAREHOUSE"),
        allowSign: me.roles.some((r) =>
          ["WAREHOUSE", "SALESPERSON"].includes(r),
        ),
        mediaWorkspace:me.roles.includes("SALESPERSON"),
        allowAR: me.roles.some((r) =>
          ["OWNER", "FINANCE", "SALESPERSON"].includes(r),
        ),
        projects: [],
        cursor: "",
        more: false,
        total: "0",
      });
      if (allowProjects) await this.projects();
      if(me.roles.some(r=>['OWNER','WAREHOUSE','SALESPERSON'].includes(r))){
        const probe=async k=>{try{const r=await request('/api/v1/delivery/my/'+k+'-scopes?limit=1');return Array.isArray(r.items)&&r.items.length>0;}catch{return false;}};
        const [allowPickTasks,allowInternalTrips]=await Promise.all([probe('pick'),probe('dispatch')]);if(this.alive&&getApp().globalData.identity?.userId===me.userId)this.setData({allowPickTasks,allowInternalTrips});
      }
    } catch (e) {
      if (this.alive) this.setData({ error: e.message });
    }
  },
  async projects(append = false) {
    if (this.data.loading) return;
    const after = append === true ? this.data.cursor : "";
    this.setData({ loading: true, error: "" });
    try {
      const d = await request(
        "/api/v1/core/master/projects?limit=25" +
          (after ? "&after=" + encodeURIComponent(after) : ""),
      );
      if (!this.alive) return;
      if (!Array.isArray(d.items) || !/^\d+$/.test(d.total))
        throw Error("项目列表不可用。");
      const all = after ? this.data.projects.concat(d.items) : d.items;
      const last = d.items[d.items.length - 1];
      this.setData({
        projects: all,
        cursor: last ? last.id : "",
        total: d.total,
        more: d.items.length === 25 && all.length < Number(d.total),
      });
    } catch (e) {
      if (this.alive) this.setData({ error: e.message });
    } finally {
      if (this.alive) this.setData({ loading: false });
    }
  },
  openMedia(e){const id=e.currentTarget.dataset.id;if(this.data.mediaWorkspace&&this.data.projects.some(p=>p.id===id))wx.navigateTo({url:"/pages/media-intake/index?projectId="+encodeURIComponent(id)});},
  openPickTasks(){if(this.data.allowPickTasks)wx.navigateTo({url:"/pages/fulfillment/index?mode=pick"});},
  openInternalTrips(){if(this.data.allowInternalTrips)wx.navigateTo({url:"/pages/fulfillment/index?mode=dispatch"});},
  openCount(){if(this.data.allowCount)wx.navigateTo({url:'/pages/inventory-count/index'});},
  openRecheck(){if(this.data.allowRecheck)wx.navigateTo({url:'/pages/recheck/index'});},
  openReceipt(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.allowDispatch && this.data.projects.some((p) => p.id === id))
      wx.navigateTo({
        url: "/pages/receipt/index?projectId=" + encodeURIComponent(id),
      });
  },
  openDispatch(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.allowDispatch && this.data.projects.some((p) => p.id === id))
      wx.navigateTo({
        url:
          "/pages/sign/index?mode=dispatch&projectId=" + encodeURIComponent(id),
      });
  },
  openSign(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.allowSign && this.data.projects.some((p) => p.id === id))
      wx.navigateTo({
        url: "/pages/sign/index?projectId=" + encodeURIComponent(id),
      });
  },
  openAR(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.allowAR && this.data.projects.some((p) => p.id === id))
      wx.navigateTo({
        url: "/pages/project-ar/index?projectId=" + encodeURIComponent(id),
      });
  },
  nextPage() {
    return this.projects(true);
  },
  async logout() {
    if (this.data.signingOut) return;
    this.setData({ signingOut: true });
    try {
      await request("/api/v1/auth/mini/logout", { method: "POST", data: {} });
      getApp().endSession();
      wx.reLaunch({ url: "/pages/login/index" });
    } catch (e) {
      if (this.alive)
        this.setData({ error: "退出尚未核实，请重试后再交接设备。" });
    } finally {
      if (this.alive) this.setData({ signingOut: false });
    }
  },
});
