// Structural build preflight. It is not WeChat DevTools, a device build or a release.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { URL, fileURLToPath } from "node:url";
const root = new URL("../../apps/miniapp/", import.meta.url),
  read = (p) => readFileSync(new URL(p, root), "utf8"),
  manifest = JSON.parse(read("app.json"));
JSON.parse(read("project.config.json"));
read("app.wxss");
for (const file of [
  "app.js",
  "lib/api.js",
  "lib/sign-tools.js",
  ...manifest.pages.map((p) => p + ".js"),
]) {
  const r = spawnSync(
    process.execPath,
    ["--check", fileURLToPath(new URL(file, root))],
    { stdio: "inherit" },
  );
  if (r.status !== 0) throw Error("Invalid JS: " + file);
}
for (const p of manifest.pages) {
  JSON.parse(read(p + ".json"));
  const s = read(p + ".wxml");
  if (!s.includes("<view") || !s.includes("</view>"))
    throw Error("Missing native layout: " + p);
}
console.log(
  "Native source and manifest preflight passed (" +
    manifest.pages.length +
    " pages); DevTools and device build not certified.",
);
