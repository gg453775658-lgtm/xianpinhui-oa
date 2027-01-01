import { nativeSign } from "./mini-sign-flow.mjs";
import { goodsReceiptFixtureHelpers as D } from "../core/receipt-disposition-suite.mjs";
import { seedFlow } from "./flow-seed.mjs";
import { URL } from "node:url";
// Manual end-to-end launcher. Do not register fixture routes in regular start:api.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { buildApp } from "../../apps/api/dist/app.js";
import { AuthSessions, ROLE_CODES, sql } from "../../packages/db/dist/index.js";
import { createSQLiteFixture } from "../../packages/db/dist/fixture.js";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
const confirm = "ISOLATED_TEST_ONLY";
assert.equal(process.env.XPH_UI_FIXTURE, confirm);
const serve = process.argv.includes("--serve");
const dest = process.env.XPH_UI_SCREEN_DIR;
if (!serve) {
  assert.ok(dest);
  await mkdir(dest, { recursive: true });
}
const role = process.env.XPH_UI_LOCAL_ROLE,
  localPassword = process.env.XPH_UI_LOCAL_PASSWORD;
if (serve) {
  assert.ok(ROLE_CODES.includes(role), "select an isolated role");
  assert.ok(
    localPassword && localPassword.length >= 16,
    "supply an ephemeral test password via environment",
  );
}
const f = await createSQLiteFixture(),
  p = H.plan();
let app;
try {
  if (serve) p.password[role] = localPassword;
  await H.seed(f.db, p);
  const customer = randomUUID();
  await f.db.transaction(async (tx) => {
    await tx.execute(
      sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_UI_C','[示例] 试点客户','ACTIVE',1)`,
    );
    await tx.execute(
      sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${p.project.p1},${customer},'ACTIVE','2000-01-01',NULL,1)`,
    );
  });
  await H.credentials(f.db, p, ROLE_CODES);
  const discovery = createServer();
  await new Promise((yes, no) => {
    discovery.once("error", no);
    discovery.listen(0, "127.0.0.1", yes);
  });
  const port = serve ? 4175 : discovery.address().port;
  await new Promise((yes, no) => discovery.close((e) => (e ? no(e) : yes())));
  const origin = "http://127.0.0.1:" + port;
  app = buildApp({
    fixtureAuth: {
      sessions: AuthSessions.fixture(f.db, confirm, randomBytes(32)),
      confirm,
      webOrigin: origin,
    },
    fixtureEvidence: f.evidenceStore,
  });
  const dist = new URL("../../apps/web/dist/", import.meta.url);
  const servingIndex = await readFile(new URL("index.html", dist));
  app.get("/", async (_req, reply) =>
    reply.type("text/html; charset=utf-8").send(servingIndex),
  );
  for (const n of await readdir(new URL("assets/", dist))) {
    if (!/^index-[a-z0-9_-]+\.(js|css)$/i.test(n))
      throw Error("Unexpected static artifact");
    const servingAsset = await readFile(new URL("assets/" + n, dist));
    app.get("/assets/" + n, async (_req, reply) =>
      reply
        .type(n.endsWith(".js") ? "application/javascript" : "text/css")
        .send(servingAsset),
    );
  }
  await app.listen({ port, host: "127.0.0.1" });
  const ep = { app, origin };
  if (serve) {
    const token = await H.login(ep, p, "PURCHASER", "MINI");
    const resp = await H.http(
      ep,
      "POST",
      H.base(p.project.p1),
      { authorization: "Bearer " + token, "idempotency-key": randomUUID() },
      H.po(p),
    );
    assert.equal(resp.status, 200);
    assert.equal(resp.data.status, "DRAFT");
  }
  if (serve) {
    console.log(
      "Isolated fixture ready at " +
        origin +
        " · organization EX_PO_ORG; generated sample login: ex_po_" +
        role.toLowerCase() +
        "; no production connection.",
    );
    await new Promise((resolve) => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
    });
  } else {
    const proc = spawn(
      "python",
      [fileURLToPath(new URL("browser-smoke.py", import.meta.url))],
      {
        stdio: ["pipe", "inherit", "inherit"],
        env: { ...process.env, XPH_UI_ORIGIN: origin, XPH_UI_SCREEN_DIR: dest },
      },
    );
    proc.stdin.end(
      JSON.stringify({
        passwords: Object.fromEntries(
          ROLE_CODES.map((r) => [r, p.password[r]]),
        ),
        pid: p.project.p1,
        party: p.supplier.s1,
        manufacturer: p.manufacturer.m1,
        production: D.day(-10),
        end: D.day(20),
        customer,
        sku: p.sku.k1,
        unit: p.unit.case1,
        date: H.po(p).plannedDeliveryDate,
        wid: p.warehouse.w1,
      }),
    );
    const code = await new Promise((yes, no) => {
      proc.on("error", no);
      proc.on("exit", yes);
    });
    assert.equal(code, 0);
    if (
      process.argv.includes("--flow") ||
      process.argv.includes("--quality-flow")
    ) {
      const { nativeToken, ...flow } = await seedFlow(
        f,
        p,
        ep,
        customer,
        process.argv.includes("--quality-flow"),
      );
      const child = spawn(
        "python",
        [fileURLToPath(new URL("browser-flow.py", import.meta.url))],
        {
          stdio: ["pipe", "inherit", "inherit"],
          env: {
            ...process.env,
            XPH_UI_ORIGIN: origin,
            XPH_UI_SCREEN_DIR: dest,
          },
        },
      );
      child.stdin.end(
        JSON.stringify({
          ...flow,
          passwords: Object.fromEntries(
            [...ROLE_CODES, "WAREHOUSE2"].map((r) => [r, p.password[r]]),
          ),
          pid: p.project.p1,
          wid: p.warehouse.w1,
        }),
      );
      const status = await new Promise((ok, no) => {
        child.once("error", no);
        child.once("exit", ok);
      });
      assert.equal(status, 0);
      const actual = (
        await f.db.read(
          sql`SELECT (SELECT COALESCE(SUM(qty_e3),0) FROM stock_move) AS inbound,(SELECT COALESCE(SUM(qty_e3),0) FROM stock_out_move) AS issued,(SELECT COALESCE(SUM(qty_e3),0) FROM delivery_signature_post_line) AS signed,(SELECT COUNT(*) FROM receivable_open_item WHERE org_id=${p.org} AND project_id=${p.project.p1}) AS ars`,
        )
      )[0];
      assert.deepEqual(
        Object.fromEntries(
          Object.entries(actual).map(([k, v]) => [k, String(v)]),
        ),
        { inbound: "5000", issued: "3000", signed: "2000", ars: "1" },
      );
      console.log(
        "PASS actual SQLite reconciliation: 5.000 in, 3.000 out, 2.000 signed, 1.000 in transit, 1 project AR; no real funds.",
      );
      await nativeSign(ep, p, nativeToken);
    }
    console.log(
      "Real Fastify / SQLite / browser loopback smoke passed. Screenshots: " +
        join(dest, "*.png"),
    );
  }
} finally {
  if (app) await app.close();
  await f.close();
}
