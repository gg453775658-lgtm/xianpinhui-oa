// Scope-local metadata only: no identity token, password, price, customer name, payload or contact information.
export class PendingDifferent extends Error {}
export async function acquireIntent(scope: string, body: object) {
  const slot = "xph:ui:pending:" + scope;
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(body)),
  );
  const digest = Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  let previous: { hash: string; key: string } | null;
  try {
    const raw = sessionStorage.getItem(slot);
    previous = raw ? JSON.parse(raw) : null;
  } catch {
    throw Error("无法安全记录请求号，当前操作未发送。");
  }
  if (previous) {
    if (
      typeof previous.key !== "string" ||
      !/^[0-9a-f-]{36}$/.test(previous.key) ||
      previous.hash !== digest
    )
      throw new PendingDifferent(
        "当前账号在此项目仍有一笔待核对的制单请求；请先恢复原单或在列表核对后联系测试管理员。不会改用新请求号。",
      );
    return { slot, key: previous.key };
  }
  const key = crypto.randomUUID();
  try {
    sessionStorage.setItem(slot, JSON.stringify({ hash: digest, key }));
  } catch {
    throw Error("无法安全保留请求号，当前操作未发送。");
  }
  return { slot, key };
}
export function completeIntent(slot: string, key: string) {
  try {
    const x = JSON.parse(sessionStorage.getItem(slot) || "null");
    if (x?.key === key) sessionStorage.removeItem(slot);
  } catch {
    /* Do not make a second mutation on storage error. */
  }
}
