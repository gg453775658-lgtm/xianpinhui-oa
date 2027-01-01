// Integration-only gated launcher: C1/C2 helpers must be on the local stack. No live merchant/warehouse.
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
    [fileURLToPath(new URL("reverse-browser.py", import.meta.url))],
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
        ["SALESPERSON", "WAREHOUSE", "OWNER", "DUAL", "FINANCE"].map((r) => [
          r,
          x.tokens[r + ":WEB"].cookie,
        ]),
      ),
      pid: x.pid,
      wid: x.w,
      date: source.dispatchBusinessDay,
      dispatch,
      sig: sig.id,
    }),
  );
  assert.equal(
    await new Promise((ok, no) => {
      child.once("exit", ok);
      child.once("error", no);
    }),
    0,
  );
  const [totals] = await f.db.read(
    sql`SELECT (SELECT COUNT(*) FROM rejected_return_posting) AS returns,(SELECT COUNT(*) FROM signed_return_posting) AS corrections,(SELECT COUNT(*) FROM receivable_open_item) AS ar`,
  );
  assert.equal(String(totals.returns), "1");
  assert.equal(String(totals.corrections), "1");
  assert.equal(String(totals.ar), "1");
  console.log(
    "PASS actual SQLite posted quarantined return and signed reversal, original AR not deleted.",
  );
} finally {
  if (x) await x.ep.app.close();
  await f.close();
}
