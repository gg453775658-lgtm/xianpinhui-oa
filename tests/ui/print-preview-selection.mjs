// Actual Vue setup, real api() wrapper and controllably delayed example responses.
// No database, Chromium, physical printer, real information or writes to any API.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const root = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const src = root + 'src/DeliveryPrint.vue';
const { compileScript, parse } = web('vue/compiler-sfc');
const { createRenderer, h, nextTick } = web('vue');
const { createServer } = await import(pathToFileURL(web.resolve('vite')));
const {descriptor} = parse(await readFile(src,'utf8'));
const tmp = root + 'src/.print-fixture-' + randomUUID() + '.ts';
await writeFile(tmp, compileScript(descriptor, {id:'preview-fixture'}).content);
let server, app;
const originalFetch = globalThis.fetch, originalWindow = globalThis.window;
try {
  server = await createServer({configFile:false,root,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,watch:null},logLevel:'error'});
  const view = (await server.ssrLoadModule(tmp.slice(root.length-1))).default;
  const pending=[];
  const row = {baseQtyE3:'1000',manufacturerNameBasis:'FROZEN_EXPECTED_MATCH',baseUnitName:'份'};
  const reply=data=>Response.json(data);
  globalThis.fetch = async (path, options)=>{
    assert.equal(options.method,'GET');
    if (path==='/api/v1/example/dispatches?limit=25') return reply({items:[{id:'A'},{id:'B'}], total:'2'});
    const match=path.match(/^\/api\/v1\/example\/dispatches\/([AB])\/print-preview$/);
    assert.ok(match);
    // Model an old read or body which has already passed the transport's abort boundary.
    return await new Promise(resolve=>pending.push(()=>resolve(reply({previewKind:'INTERNAL_SOFTWARE_PREVIEW',
      notFormalDeliveryDocument:true,formalNumberIssued:false,printerReceiptAvailable:false,
      header:{customerName:'示例客户'+match[1],dispatchedBaseQtyE3:'1000'},rows:[row]}))));
  };
  let calls=0, vm;
  globalThis.window = {print(){calls++;}};
  const renderer=createRenderer({createElement:()=>({}),insert(){},remove(){},patchProp(){}});
  app=renderer.createApp({setup(){vm=view.setup({base:'/api/v1/example'},{expose(){},emit(){}});return ()=>h('div');}});
  app.mount({});
  for(let tick=0;vm.sources.value.length===0&&tick<10;tick++) await new Promise(setImmediate);
  assert.equal(vm.sources.value.length,2);
  const select=async key=>{vm.selection.value=key;await nextTick();};
  const start=async key=>{await select(key);const done=vm.read();assert.equal(vm.busy.value,true);return {done};};

  for(const keys of [['B'],['B','A']]){
    const a=await start('A');
    for(const key of keys)await select(key);
    pending.shift()();await a.done;
    assert.equal(vm.preview.value,null,'Old paper must not reappear after source selection changes');
    vm.printSheet();assert.equal(calls,0);
  }
  const a=await start('A'), b=await start('B');
  assert.equal(pending.length,2,'B must load without waiting for A');
  pending.shift()();await a.done;
  assert.equal(vm.busy.value,true,'Stale A must not unlock pending B');
  assert.equal(vm.preview.value,null);
  pending.shift()();await b.done;
  assert.equal(vm.preview.value.header.customerName,'示例客户B');
  vm.printSheet();assert.equal(calls,1);
  await select('A');assert.equal(vm.preview.value,null);
  vm.printSheet();assert.equal(calls,1);
  console.log('PASS: delayed A→B, A→B→A, overlapping A/B, current paper print, clear on reselection (actual component setup)');
} finally {
  app?.unmount();globalThis.fetch=originalFetch;
  if(originalWindow===undefined)delete globalThis.window;else globalThis.window=originalWindow;
  await server?.close();await unlink(tmp);
}
