const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function uuid(v) {
  return typeof v === "string" && uuidPattern.test(v);
}
function qty(v, max) {
  const m = /^(0|[1-9]\d{0,15})(?:\.(\d{1,3}))?$/.exec(v || "0");
  if (!m || !/^\d+$/.test(max)) throw Error("请填写最多三位小数的实际数量。");
  const n = (m[1] + (m[2] || "").padEnd(3, "0")).replace(/^0+(?=\d)/, "");
  const lim = String(max).replace(/^0+(?=\d)/, "");
  if (n.length > lim.length || (n.length === lim.length && n > lim))
    throw Error("不能超过本层当前剩余数量。");
  return n;
}
function pretty(n) {
  if (!/^\d+$/.test(n)) return "待核";
  const x = String(n).padStart(4, "0");
  return x.slice(0, -3) + "." + x.slice(-3);
}
async function requestKey(actor, pid, wid, dispatchId, action = "signature") {
  if (![actor, pid, wid, dispatchId].every(uuid))
    throw Error("来源或员工范围无效。");
  if (!["signature", "dispatch", "arrival", "quarantine-submit", "quarantine-review", "quarantine-cancel", "count-primary", "count-secondary","media-capture","media-confirm","fulfillment-pick-record","fulfillment-pick-review","fulfillment-core-refusal"].includes(action))
    throw Error("不允许的业务动作。");
  const slot =
    "xph:mini:" +
    action +
    ":" +
    actor +
    ":" +
    pid +
    ":" +
    wid +
    ":" +
    dispatchId;
  let key;
  try {
    key = wx.getStorageSync(slot);
  } catch {
    throw Error("不能安全保存请求号，本次不会发送。");
  }
  if (key) {
    if (!uuid(key)) throw Error("原请求号无法核验，不另发新单。");
    return { key, slot };
  }
  if (typeof wx.getRandomValues !== "function")
    throw Error("当前微信基础库不支持安全请求号，不会提交。");
  const bytes = await new Promise((ok, no) =>
    wx.getRandomValues({
      length: 16,
      success: (r) => ok(new Uint8Array(r.randomValues)),
      fail: () => no(Error("无法生成安全请求号。")),
    }),
  );
  if (bytes.length !== 16) throw Error("随机数长度异常，不发送。");
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
  key = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
  try {
    wx.setStorageSync(slot, key);
    if (wx.getStorageSync(slot) !== key) throw Error();
  } catch {
    throw Error("无法安全保留原请求号，本次不会发送。");
  }
  return { key, slot };
}
function finish(slot, key) {
  try {
    if (wx.getStorageSync(slot) === key) wx.removeStorageSync(slot);
  } catch {
    /* Safe replay of the same completed operation only. */
  }
}
module.exports = { qty, pretty, uuid, requestKey, finish };
