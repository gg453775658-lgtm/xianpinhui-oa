// The only web credential is the existing HttpOnly cookie. Never cache API responses.
export class ApiError extends Error {
  constructor(status, requestId = "") {
    super("Request failed");
    this.status = status;
    this.requestId = requestId;
  }
}
export const messageFor = (e) =>
  ({
    0: "无法连接服务器。请检查网络后重试。",
    400: "输入格式不正确，请重新检查。",
    401: "员工凭证不正确或会话已失效，请重新登录。",
    403: "当前员工没有此范围的操作权限。",
    404: "此记录不存在或该接口尚未在这个环境启用。",
    409: "记录已变化，请刷新并核对后重试。",
    422: "提交不符合业务条件，请重新核对。",
    429: "请求过于频繁，请稍后再试。",
    503: "暂时无法核验，请稍后重试。",
  })[e?.status] ?? "服务暂时不可用，请稍后重试。";
/** @param {string} path @param {{method?:string,body?:unknown,signal?:AbortSignal,key?:string}} [options] */
export async function api(path, { method = "GET", body, signal, key } = {}) {
  if (!/^\/api\/v1\//.test(path)) throw new Error("Invalid API path");
  const headers = { accept: "application/json" };
  if (method !== "GET") {
    headers["content-type"] = "application/json";
    const csrf = document.cookie
      .split(";")
      .map((x) => x.trim())
      .filter((x) => x.startsWith("__Host-xph_csrf="));
    if (csrf.length === 1 && path !== "/api/v1/auth/web/login")
      headers["x-csrf-token"] = csrf[0].slice("__Host-xph_csrf=".length);
    if (key) headers["idempotency-key"] = key;
  }
  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError(0);
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      response.headers.get("x-request-id") || "",
    );
  if (!response.headers.get("content-type")?.includes("application/json"))
    throw new ApiError(503);
  return response.json();
}
export function decimal(raw, places) {
  if (raw === null || raw === undefined || !/^[-]?\d+$/.test(String(raw)))
    return "—";
  const negative = String(raw).startsWith("-");
  const n = String(raw)
    .replace(/^-/, "")
    .padStart(places + 1, "0");
  return (negative ? "-" : "") + n.slice(0, -places) + "." + n.slice(-places);
}
