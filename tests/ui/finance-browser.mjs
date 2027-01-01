// Integration-only gated launcher: C3/C4 helpers must be on the local stack. No live merchant/warehouse.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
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
  // A second current project customer and the existing second supplier
  // intentionally have never generated any AR/AP source.
  const advanceCustomer=randomUUID(),advanceSupplier=x.p.supplier.s2;
  await f.db.transaction(async tx=>{
    await tx.execute(sql`INSERT INTO customer(id,org_id,code,name,status,version) VALUES(${advanceCustomer},${x.p.org},'EX_ADVANCE','[示例] 无历史应收客户','ACTIVE',1)`);
    await tx.execute(sql`INSERT INTO project_customer(org_id,project_id,customer_id,status,valid_from,valid_until_exclusive,version) VALUES(${x.p.org},${x.pid},${advanceCustomer},'ACTIVE','2000-01-01',NULL,1)`);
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
  const [prior]=await f.db.read(sql`SELECT (SELECT COUNT(*) FROM receivable_open_item WHERE customer_id=${advanceCustomer}) AS ar,(SELECT COUNT(*) FROM open_item WHERE supplier_id=${advanceSupplier}) AS ap`);
  assert.equal(String(prior.ar),"0");assert.equal(String(prior.ap),"0");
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
      advanceCustomer,advanceSupplier,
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
  const [after]=await f.db.read(sql`SELECT (SELECT COUNT(*) FROM receivable_open_item WHERE customer_id=${advanceCustomer}) AS ar,(SELECT COUNT(*) FROM open_item WHERE supplier_id=${advanceSupplier}) AS ap,(SELECT COUNT(*) FROM cash_record_request r JOIN cash_record_part p ON p.request_id=r.id JOIN cash_record_posting h ON h.part_id=p.id WHERE r.org_id=${x.p.org} AND p.project_id=${x.pid} AND ((r.party_id=${advanceCustomer} AND r.direction='RECEIPT') OR (r.party_id=${advanceSupplier} AND r.direction='PAYMENT'))) AS advances`);
  assert.equal(String(after.ar),"0");assert.equal(String(after.ap),"0");assert.equal(String(after.advances),"2");
  const [papers]=await f.db.read(sql`SELECT COUNT(*) AS n FROM invoice_record_request r JOIN invoice_record q ON q.request_id=r.id WHERE r.org_id=${x.p.org} AND ((r.party_id=${advanceCustomer} AND r.direction='SALES') OR (r.party_id=${advanceSupplier} AND r.direction='PURCHASE'))`);
  assert.equal(String(papers.n),"2");
  console.log("PASS ordinary finance prepayment and advance receipt on legitimate counterparties without historical AR/AP, no new AR/AP.");
  console.log(
    "PASS actual signed sale: full receipt and allocation, paper register and match. Cash outstanding and invoice allowance both independently reconciled to zero.",
  );
} finally {
  if (x) await x.ep.app.close();
  await f.close();
}
