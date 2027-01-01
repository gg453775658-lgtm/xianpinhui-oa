import { URL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { randomBytes } from "node:crypto";
import { AuthSessions, ROLE_CODES } from "../../packages/db/dist/index.js";
import { createSQLiteFixture } from "../../packages/db/dist/fixture.js";
import { featureFixtureHelpers as H } from "../core/purchase-order-suite.mjs";
const withinModule = (source, ctx) =>
  runInNewContext("(function(){" + source + "\n})()", ctx);
const read = (name) =>
  readFile(new URL("../../apps/miniapp/" + name, import.meta.url), "utf8");
test("native Page logic x six server-authenticated roles; VM transport reaches the actual loopback SQLite API (not device proof)", async () => {
  const f = await createSQLiteFixture(),
    p = H.plan();
  let ep;
  try {
    await H.seed(f.db, p);
    await H.credentials(f.db, p, ROLE_CODES);
    ep = await H.endpoint(
      AuthSessions.fixture(f.db, "ISOLATED_TEST_ONLY", randomBytes(32)),
      f.evidenceStore,
    );
    const [appCode, apiCode, loginCode, homeCode, arCode] = await Promise.all(
      [
        "app.js",
        "lib/api.js",
        "pages/login/index.js",
        "pages/home/index.js",
        "pages/project-ar/index.js",
      ].map(read),
    );
    for (const role of ROLE_CODES) {
      let app,
        page,
        url = "";
      const module = { exports: {} };
      const wx = {
        reLaunch(o) {
          url = o.url;
        },
        request: async (o) => {
          const requested = new URL(o.url);
          assert.equal(requested.origin, "http://127.0.0.1:4175");
          const d = await H.http(
            ep,
            o.method,
            requested.pathname + requested.search,
            o.header,
            o.data,
          );
          o.success({ statusCode: d.status, data: d.data });
        },
      };
      const context = {
        App(x) {
          app = x;
        },
        Page(x) {
          page = x;
          page.setData = (patch) => Object.assign(page.data, patch);
        },
        wx,
        getApp: () => app,
        module,
        require: (name) => {
          assert.equal(name, "../../lib/api");
          return module.exports;
        },
      };
      withinModule(appCode, context);
      withinModule(apiCode, context);
      withinModule(loginCode, context);
      Object.assign(page.data, {
        org: "EX_PO_ORG",
        login: "ex_po_" + role.toLowerCase(),
        pass: p.password[role],
      });
      await page.submit();
      assert.equal(page.data.error, "");
      assert.equal(url, "/pages/home/index");
      assert.equal(app.globalData.identity.userId, p.user[role]);
      assert.equal(page.data.pass, "");
      withinModule(homeCode, context);
      page.onLoad();
      await page.onShow();
      assert.equal(page.data.error, "");
      assert.ok(page.data.role);
      if (role === "ADMIN") assert.equal(page.data.allowProjects, false);
      else assert.ok(page.data.projects.some((r) => r.id === p.project.p1));
      const home = page;
      if (["OWNER", "FINANCE", "SALESPERSON"].includes(role)) {
        withinModule(arCode, context);
        page.onLoad({ projectId: p.project.p1 });
        await page.onShow();
        assert.equal(page.data.error, "");
        assert.equal(page.data.total, "0");
        assert.equal(page.data.list.length, 0);
        page.onUnload();
      }
      await home.logout();
      assert.equal(url, "/pages/login/index");
      assert.equal(app.globalData.token, "");
    }
  } finally {
    if (ep) await ep.app.close();
    await f.close();
  }
});
