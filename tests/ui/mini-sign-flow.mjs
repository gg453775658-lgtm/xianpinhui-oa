import { URL } from "node:url";
// Real Fastify/SQLite and the unchanged native Page callbacks. wx platform UI is not emulated or certified.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
export async function nativeSign(ep, p, token) {
  const src = (n) =>
      readFile(new URL("../../apps/miniapp/" + n, import.meta.url), "utf8"),
    scripts = await Promise.all(
      ["lib/api.js", "lib/sign-tools.js", "pages/sign/index.js"].map(src),
    );
  const store = new Map(),
    app = {
      globalData: { token, epoch: 1, identity: { userId: p.user.WAREHOUSE } },
    },
    modules = {},
    sent = [];
  let page,
    lost = true;
  const wx = {
    reLaunch() {
      throw Error("unexpected navigation");
    },
    getRandomValues(o) {
      o.success({
        randomValues: Uint8Array.from(randomBytes(o.length)).buffer,
      });
    },
    getStorageSync: (k) => store.get(k) || "",
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k),
    async request(o) {
      const url = new URL(o.url);
      assert.equal(url.origin, "http://127.0.0.1:4175");
      const path = url.pathname + url.search;
      const r = await H.http(ep, o.method, path, o.header, o.data);
      if (o.method === "POST") {
        sent.push({
          key: o.header["idempotency-key"],
          id: r.data.signatureId,
          status: r.status,
        });
        if (lost && r.status === 200) {
          lost = false;
          o.fail({
            errMsg: "simulated response loss AFTER actual backend wrote",
          });
          return;
        }
      }
      o.success({ statusCode: r.status, data: r.data });
    },
  };
  const ctx = {
    wx,
    getApp: () => app,
    Uint8Array,
    require: (n) => modules[n],
    Page: (p) => {
      page = p;
      page.setData = (patch) => Object.assign(page.data, patch);
    },
  };
  for (const [i, key] of ["../../lib/api", "../../lib/sign-tools"].entries()) {
    const module = { exports: {} };
    runInNewContext("(function(){" + scripts[i] + "\n})()", { ...ctx, module });
    modules[key] = module.exports;
  }
  runInNewContext(scripts[2], ctx);
  const event = (id) => ({ currentTarget: { dataset: { id } } });
  page.onLoad({ projectId: p.project.p1 });
  await page.onShow();
  assert.equal(page.data.error, "");
  await page.chooseWarehouse(event(p.warehouse.w1));
  assert.equal(page.data.error, "");
  assert.equal(page.data.list.length, 1);
  await page.open(event(page.data.list[0].id));
  assert.equal(page.data.error, "");
  assert.equal(page.data.lines.length, 1);
  assert.equal(page.data.lines[0].remaining, "1.000");
  page.quantity({
    currentTarget: { dataset: { idx: 0 } },
    detail: { value: "1.001" },
  });
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.now());
  page.date({ detail: { value: date } });
  page.proof({ detail: { value: "POD-MAN-2027-000003" } });
  page.acknowledge({ detail: { value: ["checked"] } });
  await page.submit();
  assert.match(page.data.error, /不能超过/);
  assert.equal(sent.length, 0);
  page.quantity({
    currentTarget: { dataset: { idx: 0 } },
    detail: { value: "1" },
  });
  page.acknowledge({ detail: { value: ["checked"] } });
  await page.submit();
  assert.equal(sent[0].status, 200);
  assert.equal(store.size, 1);
  assert.match(page.data.error, /无法连接/);
  await page.submit();
  assert.equal(page.data.error, "");
  assert.match(page.data.ack, /服务器已登记签收/);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(store.size, 0);
  page.onUnload();
  console.log(
    "PASS native Page/real SQLite: 1.001 overage blocked locally, 1.000 signed via real MINI bearer; after actual commit lost response, two submits one signature/key; not WeChat device proof.",
  );
}
