import { URL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { decimal } from "../../apps/web/src/api.js";
import { scopePath, pages, roles } from "../../apps/web/src/catalog.js";
import { definition } from "../../packages/db/dist/index.js";
import { readFile, access } from "node:fs/promises";
test("visible Web entries match the registered server role catalogue (scope checks stay on server)", () => {
  const actions = {
    evidence:"evidence.record.read",
    printing:"stock.dispatch.read",
    purchase: "purchase.read",
    arrival: "receipt.read",
    stock: "inventory.read",
    sales: "sales.read",
    dispatch: "stock.dispatch.read",
    signature: "delivery.signature.read",
    // The isolated #33 base lacks optional C1/C2 registrars. Their frozen four-role read scope is the same as signature.read; the integration overlay also checks their actual actions.
    reject: "delivery.signature.read",
    signed: "delivery.signature.read",
    finance: "invoice.read",
    ledger: "project.ledger.read",
    ar: "receivable.read",
  };
  for (const p of pages)
    assert.deepEqual(
      [...p.roles].sort(),
      [...definition(actions[p.key]).roles].filter(r=>p.key!=="printing"||r!=="FINANCE").sort(),
    );
  assert.equal(Object.keys(roles).length, 6);
});
test("no precision loss in monetary and physical quantities", () => {
  assert.equal(decimal("9223372036854775807", 2), "92233720368547758.07");
  assert.equal(decimal("1", 3), "0.001");
  assert.equal(decimal("0", 2), "0.00");
  assert.equal(decimal(null, 2), "—");
});
test("warehouse context is required and scopes stay explicit", () => {
  const a = "11111111-1111-4111-8111-111111111111",
    b = "22222222-2222-4222-8222-222222222222",
    page = pages.find((x) => x.key === "stock");
  assert.throws(() => scopePath(page, a));
  assert.throws(() => scopePath(page, "bad", b));
  assert.equal(
    scopePath(page, a, b),
    "/api/v1/core/projects/" + a + "/warehouses/" + b + "/inventory-layers",
  );
});
test("all native mini pages are present and native test build has no deploy AppID", async () => {
  const base = new URL("../../apps/miniapp/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("app.json", base), "utf8"),
  );
  for (const page of manifest.pages)
    for (const ext of ["js", "json", "wxml"])
      await access(new URL(page + "." + ext, base));
  assert.equal(
    JSON.parse(await readFile(new URL("project.config.json", base), "utf8"))
      .appid,
    "touristappid",
  );
});
