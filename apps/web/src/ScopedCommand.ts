import { api } from "./api.js";
import { acquireIntent, completeIntent, PendingDifferent } from "./intent";
export async function scopedCommand(path: string, actor: string, body: object) {
  const { slot, key } = await acquireIntent(actor + ":" + path, body);
  try {
    const r = await api(path, { method: "POST", key, body });
    if (!r.requestId) throw Error("No confirmed receipt");
    completeIntent(slot, key);
    return r;
  } catch (e) {
    const x = e as { status?: number };
    if (x.status && x.status >= 400 && x.status < 500)
      completeIntent(slot, key);
    throw e;
  }
}
export function friendly(e: unknown) {
  if (e instanceof PendingDifferent) return e.message;
  const x = e as { status?: number; message?: string };
  return x.status === 409
    ? "状态、额度、日期或版本已变化，请刷新后重新核对。"
    : x.status === 422
      ? "实际数量、证据或单据关系不符合条件；未提交。"
      : x.status === 403 || x.status === 404
        ? "无此授权、记录不存在或不满足异人操作条件。"
        : x.status
          ? "服务器未确认此操作，请查询原单再决定。"
          : x.message || "服务暂无法确认。";
}
