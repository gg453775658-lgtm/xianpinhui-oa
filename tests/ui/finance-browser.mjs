// Integration-only gated launcher: C3/C4 helpers must be on the local stack. No live merchant/warehouse.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";
import { createSQLiteFixture } from "../../packages/db/dist/fixture.js";
import { sql } from "../../packages/db/dist/index.js";
assert.equal(process.env.XPH_UI_FIXTURE, "ISOLATED_TEST_ONLY");
const dir = process.env.XPH_UI_SCREEN_DIR;
assert.ok(dir);
await mkdir(dir, { recursive: true });
const f = await createSQLiteFixture();
let x;
try {
  const { outcomeFixture } = await import("../core/rejected-return-suite.mjs"),
    { reservationStockFixture } = await import("../core/reservation-suite.mjs");
  x = await outcomeFixture(f);
  await f.db.transaction(async (tx) => {
    const org = x.p.org,
      actor = x.p.user.BUYER2; // disposable authorized maker, separate from poster
    await tx.execute(
      sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${actor},'FINANCE')`,
    );
    await tx.execute(
      sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${actor},'FINANCE',${x.pid})`,
    );
    await tx.execute(
      sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${actor},'FINANCE',${x.w})`,
    );
  });
  await x.relogin();
  await reservationStockFixture(
    x.C,
    x.ep,
    x.p,
    x.m,
    "EX-UI-RETURN",
    10000,
    12,
    "20000",
  );
  const dispatch = await x.send(
      await x.hold(await x.sale(10000), 10000),
      10000,
    ),
    source = await x.src(dispatch);
  const sig = await x.sign(
    dispatch,
    x.signBody(source, [[source.allocations[0], 6000]]),
  );
  await x.approveSign(sig);
  const ar = await x.signPost(sig, source);
  assert.ok(ar.receivableId);
  const child = spawn(
    "python",
    [fileURLToPath(new URL("finance-browser.py", import.meta.url))],
    {
      stdio: ["pipe", "inherit", "inherit"],
      env: {
        ...process.env,
        XPH_UI_ORIGIN: x.ep.origin,
        XPH_UI_DIST: fileURLToPath(
          new URL("../../apps/web/dist/", import.meta.url),
        ),
      },
    },
  );
  child.stdin.end(
    JSON.stringify({
      tokens: Object.fromEntries(
        ["OWNER", "BUYER2", "FINANCE"].map((r) => [
          r,
          x.tokens[r + ":WEB"].cookie,
        ]),
      ),
      pid: x.pid,
      wid: x.w,
      date: source.dispatchBusinessDay,
      dispatch,
      ar: ar.receivableId,
      customer: x.customer,
    }),
  );
  assert.equal(
    await new Promise((ok, no) => {
      child.once("exit", ok);
      child.once("error", no);
    }),
    0,
  );
  const a = (
    await x.C.get("FINANCE", x.base + "/invoice-sources/AR/" + ar.receivableId)
  ).data;
  const state = typeof a === "string" ? JSON.parse(a) : a;
  assert.equal(state.outstandingCents, "0");
  assert.equal(state.available.grossCents, "0");
  console.log(
    "PASS actual signed sale: full receipt and allocation, paper register and match. Cash outstanding and invoice allowance both independently reconciled to zero.",
  );
} finally {
  if (x) await x.ep.app.close();
  await f.close();
}
