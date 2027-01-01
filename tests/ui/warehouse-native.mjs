import { URL } from "node:url";
// Real Fastify/SQLite and the unchanged native Page callbacks. wx platform UI is not emulated or certified.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
import { outcomeFixture } from "../core/rejected-return-suite.mjs";
import { reservationStockFixture } from "../core/reservation-suite.mjs";
import { createSQLiteFixture } from "../../packages/db/dist/fixture.js";
async function harness(ep, token, actor, mode, lose = false) {
  const src = (n) =>
      readFile(new URL("../../apps/miniapp/" + n, import.meta.url), "utf8"),
    scripts = await Promise.all(
      [
        "lib/api.js",
        "lib/sign-tools.js",
        mode === "arrival" ? "pages/receipt/index.js" : "pages/sign/index.js",
      ].map(src),
    );
  const store = new Map(),
    app = {
      globalData: { token, epoch: 1, identity: { userId: actor } },
    },
    modules = {},
    sent = [];
  let page,
    lost = lose;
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
          id: r.data.dispatchId || r.data.id,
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

  return { page, sent };
}
assert.equal(process.env.XPH_UI_FIXTURE, "ISOLATED_TEST_ONLY");
const f = await createSQLiteFixture();
let x;
try {
  x = await outcomeFixture(f);
  const p = x.p,
    C = x.C,
    who = (r) => x.tokens[r + ":MINI"],
    E = (id) => ({ currentTarget: { dataset: { id } } }),
    yn = { detail: { value: ["yes"] } },
    check = { detail: { value: ["checked"] } };
  const path = H.base(x.pid),
    draft = H.ok(
      await C.post(
        "PURCHASER",
        path,
        H.po(p, {
          lines: [
            {
              skuId: p.sku.k1,
              unitId: p.unit.kg1,
              expectedUnitVersion: "1",
              qtyE3: "10000",
              purchasePriceE4: "10000",
              taxRateBps: "0",
              expectedManufacturerId: p.manufacturer.m1,
            },
          ],
        }),
      ),
    );
  H.ok(
    await C.post("PURCHASER", path + "/" + draft.id + "/submit", {
      expectedVersion: "1",
    }),
  );
  H.ok(
    await C.post("OWNER", path + "/" + draft.id + "/approve", {
      expectedVersion: "2",
    }),
  );
  const { page: w, sent: write } = await harness(
    x.ep,
    who("WAREHOUSE"),
    p.user.WAREHOUSE,
    "arrival",
    true,
  );
  w.onLoad({ projectId: x.pid });
  await w.onShow();
  await w.warehouse(E(x.w));
  await w.purchase(E(draft.id));
  assert.equal(w.data.error, "");
  w.line(E(w.data.lines[0].sourceLineId));
  const input = (key, value) =>
    w.change({ currentTarget: { dataset: { key } }, detail: { value } });
  input("arrived", "6");
  input("refused", "7");
  w.reason({ detail: { value: "0" } });
  w.confirm(yn);
  await w.save();
  assert.equal(write.length, 0);
  input("refused", "1");
  input("batch", "EX-UI-MINI-001");
  input(
    "production",
    new Date(Date.now() - 86400000).toISOString().slice(0, 10),
  );
  w.maker(yn);
  w.confirm(yn);
  await w.save();
  assert.equal(write.length, 1);
  assert.equal(write[0].status, 200);
  await w.save();
  assert.equal(write[1].id, write[0].id);
  assert.equal(write[1].key, write[0].key);
  assert.ok(w.data.receipt);
  w.confirm(yn);
  await w.submit();
  assert.equal(w.data.error, "");
  const r = H.ok(await C.get("OWNER", x.wh + "/receipts/" + write[0].id));
  assert.equal(r.status, "SUBMITTED");
  console.log(
    "PASS native receipt: real authorized PO, refuse limit enforced, 6 arrive/1 refuse/5 custody, lost write replay one original, submitted not posted.",
  );
  await reservationStockFixture(
    C,
    x.ep,
    p,
    x.m,
    "EX-NATIVE-DISPATCH",
    10000,
    12,
    "20000",
  );
  const hold = await x.hold(await x.sale(4000), 4000);
  const { page: z, sent } = await harness(
    x.ep,
    who("DUAL"),
    p.user.DUAL,
    "dispatch",
    true,
  );
  z.onLoad({ mode: "dispatch", projectId: x.pid });
  await z.onShow();
  await z.chooseWarehouse(E(x.w));
  await z.open(E(hold));
  assert.equal(z.data.error, "");
  const amount = (v) =>
    z.quantity({
      currentTarget: { dataset: { idx: 0 } },
      detail: { value: v },
    });
  amount("4.001");
  z.acknowledge(check);
  await z.submit();
  assert.equal(sent.length, 0);
  amount("3");
  z.acknowledge(check);
  await z.submit();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].status, 200);
  await z.submit();
  assert.equal(sent[1].id, sent[0].id);
  assert.equal(sent[1].key, sent[0].key);
  assert.equal(z.data.error, "");
  const mv = H.ok(
    await C.get("WAREHOUSE", x.wh + "/dispatch-sources/" + hold),
  ).item;
  assert.equal(mv.heldBaseQtyE3, "1000");
  assert.equal(mv.dispatchedBaseQtyE3, "3000");
  console.log(
    "PASS native warehouse: overpick blocked, 4 ordered/3 dispatched/1 still held, lost-response retry same physical dispatch with original key. Native Page VM not device.",
  );
} finally {
  if (x) await x.ep.app.close();
  await f.close();
}
