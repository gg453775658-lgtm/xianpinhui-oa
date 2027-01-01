import assert from "node:assert/strict";
import { randomUUID as u, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { createServer } from "node:net";
import { buildApp } from "../../apps/api/dist/app.js";
import {
  AuthSessions,
  FeatureConfiguration,
  sql,
} from "../../packages/db/dist/index.js";
import { createSQLiteFixture } from "../../packages/db/dist/fixture.js";
import { TextIntakeCapture } from "../../packages/db/dist/smart/intake-confirm/text-store.js";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
assert.equal(process.env.XPH_UI_FIXTURE, "ISOLATED_TEST_ONLY");
await mkdir(process.env.XPH_UI_SCREEN_DIR, { recursive: true });
const f = await createSQLiteFixture({ isolatedDeliverySmartLeaves: true });
let app;
try {
  const { db } = f,
    p = H.plan(),
    project = p.project.p1,
    wh = p.warehouse.w1,
    customer = u();
  await H.seed(db, p);
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${customer},${p.org},'EX_DS','[示例] 配送客户','ACTIVE',1)`,
    );
    await tx.execute(
      sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${p.org},${project},${customer},'ACTIVE','2000-01-01',NULL,1)`,
    );
  });
  await H.credentials(db, p, ["OWNER", "DUAL", "SALESPERSON"]);
  const sessions = AuthSessions.fixture(
      db,
      "ISOLATED_TEST_ONLY",
      randomBytes(32),
    ),
    cfg = new FeatureConfiguration(sessions),
    intake = new TextIntakeCapture(sessions);
  async function login(r, ch) {
    const x = await sessions.login(
      ch,
      {
        orgCode: "EX_PO_ORG",
        login: "ex_po_" + r.toLowerCase(),
        password: p.password[r],
      },
      { requestId: u(), ip: "127.0.0.1" },
    );
    assert.equal(x.kind, "ok");
    return { channel: ch, token: x.token, csrfToken: x.csrf };
  }
  const owner = await login("OWNER", "WEB"),
    reviewer = await login("DUAL", "WEB"),
    seller = await login("SALESPERSON", "WEB");
  const request = (k, v, state, roles) =>
    cfg.mutate(
      owner,
      "REQUESTED",
      k,
      null,
      { expectedVersion: String(v), state, allowedRoles: roles },
      u(),
      u(),
    );
  const accept = (a, k, id, v) =>
    cfg.mutate(a, "APPROVED", k, id, { expectedVersion: String(v) }, u(), u());
  const reqId = u(),
    txt = "[示例] 土豆2kg";
  await assert.rejects(() =>
    intake.capture(seller, project, customer, wh, txt, reqId),
  );
  await assert.rejects(() =>
    request("smart.aiCloudFree", 0, "ENABLED", ["OWNER"]),
  );
  const early = await request("smart.aiIntake", 0, "ENABLED", [
    "OWNER",
    "SALESPERSON",
  ]);
  await assert.rejects(() => accept(reviewer, "smart.aiIntake", early.id, 0));
  for (const k of ["delivery.prices", "delivery.orders", "smart.aiIntake"]) {
    const r =
      k === "smart.aiIntake"
        ? early
        : await request(k, 0, "ENABLED", ["OWNER", "SALESPERSON"]);
    await assert.rejects(() => accept(owner, k, r.id, 0));
    assert.equal((await accept(reviewer, k, r.id, 0)).status, "APPROVED");
    assert.equal((await cfg.list(owner, k)).state, "ENABLED");
  }

  const slot = createServer();
  await new Promise((ok) => slot.listen(0, "127.0.0.1", ok));
  const port = slot.address().port;
  await new Promise((ok) => slot.close(ok));
  const origin = "http://127.0.0.1:" + port;
  app = buildApp({
    fixtureAuth: { sessions, confirm: "ISOLATED_TEST_ONLY", webOrigin: origin },
  });
  await app.listen({ host: "127.0.0.1", port });
  const cookie = (q) =>
    "__Host-xph_session=" + q.token + "; __Host-xph_csrf=" + q.csrfToken;
  const child = spawn(
    "python",
    [fileURLToPath(new URL("drafts-browser.py", import.meta.url))],
    {
      stdio: ["pipe", "inherit", "inherit"],
      env: {
        ...process.env,
        XPH_UI_ORIGIN: origin,
        XPH_UI_DIST: fileURLToPath(
          new URL("../../apps/web/dist/", import.meta.url),
        ),
      },
    },
  );
  child.stdin.end(
    JSON.stringify({
      tokens: {
        OWNER: cookie(owner),
        DUAL: cookie(reviewer),
        SALESPERSON: cookie(seller),
      },
      pid: project,
      wid: wh,
      sku: p.sku.k1,
      unit: p.unit.kg1,
      customer,
    }),
  );
  assert.equal(
    await new Promise((ok, no) => {
      child.once("exit", ok);
      child.once("error", no);
    }),
    0,
  );
  const entries = await db.read(
    sql`SELECT source,COUNT(*) AS n FROM sales_order GROUP BY source ORDER BY source`,
  );
  assert.deepEqual(
    entries.map((x) => [x.source, Number(x.n)]),
    [
      ["INTERNAL_PROXY", 1],
      ["SMART_TEXT", 1],
    ],
  );
  assert.equal(
    Number((await db.read(sql`SELECT COUNT(*) AS n FROM posting_event`))[0].n),
    0,
  );
  console.log(
    "PASS two independently verified real ordinary DRAFT sources, zero postings.",
  );
} finally {
  if (app) await app.close();
  await f.close();
}
