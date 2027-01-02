// Local Developer Tools only. Do not disable domain checks for release or mirror data to an external host.
const origin = "http://127.0.0.1:4175";
function request(path, opts = {}) {
  if (!path.startsWith("/api/v1/")) return Promise.reject(Error("无效的接口"));
  const a = getApp(),
    epoch = a.globalData.epoch,
    token = a.globalData.token;
  return new Promise((yes, no) =>
    wx.request({
      url: origin + path,
      method: opts.method || "GET",
      ...(opts.data ? { data: opts.data } : {}),
      header: {
        "content-type": "application/json",
        ...(opts.key ? { "idempotency-key": opts.key } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      timeout: opts.timeout || 12000,
      success(r) {
        if (epoch !== a.globalData.epoch) return no(Error("会话已经切换。"));
        if (r.statusCode === 401 && token) {
          a.endSession();
          wx.reLaunch({ url: "/pages/login/index" });
        }
        if (r.statusCode !== 200 || !r.data || typeof r.data !== "object")
          return no(
            Object.assign(Error(
              {
                400: "输入格式不正确。",
                401: "身份核验未通过，请重新登录。",
                403: "没有此操作权限。",
                404: "无权访问、记录不存在或此环境尚未启用。",
                409: "状态或请求内容已变化，请按原单据核对，不要另发新单。",
                422: "实际数量或来源不符合条件。",
                429: "请求频繁，请稍后再试。",
              }[r.statusCode] || "服务暂时不可用。",
            ), {status:r.statusCode}),
          );
        yes(r.data);
      },
      fail() {
        no(Error("无法连接隔离服务，请在开发者工具核对本机服务。"));
      },
    }),
  );
}
module.exports = { request };
