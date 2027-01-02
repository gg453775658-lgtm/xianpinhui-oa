// Actual Vue templates, synthetic read-only props; no database or browser required.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { createServer } = await import(pathToFileURL(web.resolve('vite')));
const { default: vue } = await import(pathToFileURL(web.resolve('@vitejs/plugin-vue')));
const { createSSRApp } = web('vue');
const { renderToString } = web('vue/server-renderer');
const server = await createServer({ configFile: false, root, plugins: [vue()],
  server: { middlewareMode: true, hmr: false, watch: null }, logLevel: 'error' });
try {
  const reminders = (await server.ssrLoadModule('/src/EvidenceReminders.vue')).default;
  const desk = (await server.ssrLoadModule('/src/EvidenceDesk.vue')).default;
  const view = (extra) => renderToString(createSSRApp(reminders, {
    items: [], businessDay: '', partial: true, busy: false, filter: 'ALL', ...extra,
  }));
  const day = '2027-01-02';
  const row = { reviewState: 'SUBMITTED', dateState: 'CURRENT_PERIOD', endExclusive: '2027-01-09' };
  const waiting = await view({ busy: true });
  assert.match(waiting, /正在读取档案/);
  assert.doesNotMatch(waiting, /已加载 0|全部 0|待独立审核 0/);
  const unavailable = await view({});
  assert.match(unavailable, /不能判断是否有待办。请刷新重试/);
  assert.doesNotMatch(unavailable, /已加载 0|全部 0|待独立审核 0/);
  const initialDesk = await renderToString(createSSRApp(desk, {pid: 'example', identity: { roles: [], userId: 'example' }}));
  assert.doesNotMatch(initialDesk, /已加载记录中无此类档案/);
  const empty = await view({ businessDay: day, partial: false });
  assert.match(empty, /已加载本次查询的 0 条/);
  assert.match(empty, /待独立审核 0/);
  const partial = await view({ businessDay: day, items: [row] });
  assert.match(partial, /仅统计已加载 1 条/);
  assert.match(partial, /待独立审核 1/);
  assert.match(partial, /7天内 1/);
  const complete = await view({ businessDay: day, items: [row], partial: false });
  assert.match(complete, /已加载本次查询的 1 条/);
  assert.doesNotMatch(complete, /仍有后续记录/);
  console.log('PASS: actual evidence desk/reminder templates: initial, unavailable, empty, partial and complete states');
} finally {
  await server.close();
}
