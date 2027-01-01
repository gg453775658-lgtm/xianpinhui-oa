// Isolated preconditions, built only with official business services. No ledger rows inserted.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "../../packages/db/dist/index.js";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
import { goodsReceiptFixtureHelpers as D } from "../core/receipt-disposition-suite.mjs";
export async function seedFlow(f, p, ep, customer, withBrowserQuality = false) {
  const db = f.db,
    w = p.warehouse.w1,
    pid = p.project.p1;
  p.user.WAREHOUSE2 = randomUUID();
  p.password.WAREHOUSE2 = randomBytes(24).toString("base64url");
  await db.transaction(async (tx) => {
    const id = p.user.WAREHOUSE2;
    await tx.execute(
      sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${id},${p.org},'ex_po_warehouse2',1)`,
    );
    await tx.execute(
      sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${p.org},${id},'WAREHOUSE')`,
    );
    await tx.execute(
      sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${p.org},${id},'WAREHOUSE',${pid})`,
    );
    await tx.execute(
      sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${p.org},${id},'WAREHOUSE',${w})`,
    );
  });
  await H.credentials(db, p, ["DUAL", "WAREHOUSE2"]);
  const tokens = {};
  if (withBrowserQuality) {
    for (const [role, ch] of [
      ["PURCHASER", "MINI"],
      ["PURCHASER", "WEB"],
      ["ADMIN", "MINI"],
      ["OWNER", "WEB"],
      ["DUAL", "MINI"],
      ["DUAL", "WEB"],
      ["WAREHOUSE", "MINI"],
      ["WAREHOUSE", "WEB"],
    ])
      tokens[role + ":" + ch] = await H.login(ep, p, role, ch);
  } else {
    await D.login(ep, p, tokens, [
      "PURCHASER",
      "WAREHOUSE",
      "OWNER",
      "DUAL",
      "FINANCE",
      "ADMIN",
    ]);
  }
  const C = D.clients(ep, tokens);
  await D.approvePolicy(C, p);
  const cfg =
    "/api/v1/core/projects/" +
    pid +
    "/customers/" +
    customer +
    "/skus/" +
    p.sku.k1 +
    "/reservation-policy/requests";
  const rq = H.ok(
    await C.post("OWNER", cfg, {
      expectedVersion: "0",
      state: "ACTIVE",
      minimumRemainingDays: 0,
      maxHoldMinutes: 120,
      validUntilExclusive: D.day(30),
      basisReference: "RSV-POL-2027-000001",
    }),
  );
  H.ok(
    await C.post("DUAL", cfg + "/" + rq.id + "/approve", {
      expectedVersion: "0",
    }),
  );
  const title = await D.upload(C, ep, p),
    refs = [];
  for (const k of ["SUPPLIER_BUSINESS_LICENSE", "MANUFACTURER_SC_LICENSE"])
    refs.push((await D.evidence(C, ep, p, k)).ref);
  if (withBrowserQuality) {
    const path =
      "/api/v1/core/projects/" + pid + "/warehouses/" + w + "/receipts";
    const rows = H.ok(await C.get("WAREHOUSE", path));
    const arrived = rows.items.filter((x) => x.status === "APPROVED");
    assert.equal(arrived.length, 1);
    const a = H.ok(await C.get("WAREHOUSE", path + "/" + arrived[0].id));
    assert.equal(a.splits.length, 1);
    assert.equal(a.splits[0].temporaryCustodyBaseQtyE3, "5000");
    assert.equal(a.splits[0].immediateRejectedBaseQtyE3, "1000");
    refs.push(
      (
        await D.evidence(C, ep, p, "BATCH_INSPECTION_REPORT", {
          extra: { batchNo: a.splits[0].batchNo, skuId: p.sku.k1 },
        })
      ).ref,
    );
    return {
      nativeToken: tokens["WAREHOUSE:MINI"],
      sourceId: a.id,
      readyDisposition: null,
      qualityFlow: true,
      refs,
      title: title.id,
      businessDate: D.day(0),
    };
  }
  const po = await D.approvedPo(C, p, pid, w, "20000");
  const batch = "[示例]验收与库存-一号批";
  const arr = await D.arrival(C, p, po, "20000", "20000", "0", {
    batchNo: batch,
    endDate: D.day(20),
  });
  refs.push(
    (
      await D.evidence(C, ep, p, "BATCH_INSPECTION_REPORT", {
        extra: { batchNo: batch, skuId: p.sku.k1 },
      })
    ).ref,
  );
  const d = D.receive(
    await D.begin(C, arr, D.input(arr, 20000n, "READY_OWNED_QUALIFIED", refs)),
    1,
    "SUBMITTED",
  );
  D.receive(
    await D.decide(C, arr, d, "quality-review", "ADMIN", D.qualityBody(1)),
    2,
    "QUALITY_REVIEWED",
  );
  D.receive(
    await D.decide(
      C,
      arr,
      d,
      "finance-review",
      "FINANCE",
      D.financeBody(2, title),
    ),
    3,
    "FINANCE_REVIEWED",
  );
  D.receive(
    await D.decide(C, arr, d, "approve", "OWNER", { expectedVersion: "3" }),
    4,
    "APPROVED",
  );
  const list = H.ok(
    await C.get("OWNER", "/api/v1/core/projects/" + pid + "/sales-orders"),
  );
  assert.equal(list.items.filter((x) => x.status === "APPROVED").length, 1);
  return {
    nativeToken: tokens["WAREHOUSE:MINI"],
    readyDisposition: d.id,
    warehouse2: p.password.WAREHOUSE2,
    businessDate: D.day(0),
    dates: { production: D.day(-10), end: D.day(20) },
    readyPo: po.id,
    sourceId: arr.id,
    refs,
    title: title.id,
  };
}
