// Actual compiled Vue template + actual native Page.detail/WXML row binding.
// Synthetic read responses only, no writes, browser, database or WeChat runtime.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
const root = new URL("../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const web = createRequire(new URL("apps/web/package.json", root));
const { parse, compileTemplate } = web("vue/compiler-sfc");
const { createSSRApp } = web("vue");
const { renderToString } = web("vue/server-renderer");
const { transformSync } = createRequire(web.resolve("vite"))("esbuild");
const descriptor = parse(read("apps/web/src/InventoryCount.vue")).descriptor;
const compiled = compileTemplate({ id: "layer-keys", filename: "InventoryCount.vue",
  source: descriptor.template.content, ssr: true, ssrCssVars: [], compilerOptions: {expressionPlugins:["typescript"]} });
assert.deepEqual(compiled.errors, []);
const cjs = transformSync(compiled.code, {format:"cjs",loader:"ts"}).code;
const mod = {exports:{}};
new Function("require","module","exports", cjs)(web, mod, mod.exports);
const ids = ["00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"];
const lines = ids.map((id,i) => ({lineId:"line"+i,sourceKind:"PROCUREMENT",sourceLayerId:id,
  skuName:"[示例] 河粉",batchNo:"EX-1",baseUnitName:"袋",qualityBucket:"QUARANTINE"}));
const item = {id:"test-task",title:"[示例] 同批号双层",status:"WAIT_PRIMARY",assignedStage:"PRIMARY",
  reporting:false,history:[],lines,version:"1"};
const html = await renderToString(createSSRApp({ssrRender:mod.exports.ssrRender,setup:()=>({
  open:true,busy:false,message:"",scopeKey:"example",scopes:[],next:{},base:"/example",
  canAssign:false,tasks:[item],labels:{},item,mayRecord:true,date:"",kinds:{},qty:{line0:"5",line1:"7"}
})}));
const cards=html.match(/<article\b[^>]*>[\s\S]*?<\/article>/g)??[];
assert.equal(cards.length,2);
for(const [i,id] of ids.entries()){
  assert.match(cards[i],new RegExp("实物层编号：<code[^>]*>"+id+"<"));
  assert.match(cards[i],new RegExp('aria-label="实物层 '+id+' 的实点数量"'));
  assert.match(cards[i],new RegExp('value="'+(i===0?"5":"7")+'"'));
  assert.ok(!cards[i].includes(ids[1-i]));
  assert.ok(!cards[i].includes("快照应存"));
}
let page;
const modules={"../../lib/api":{request:async path=>{assert.equal(path,"/example/test-task");return {item};}},
  "../../lib/sign-tools":{pretty:String}};
runInNewContext(read("apps/miniapp/pages/inventory-count/index.js"),{require:k=>modules[k],Page:v=>page=v,wx:{getStorageSync(){return null;}}});
page.live=true;page.base=()=>"/example";page.data.scope={key:"example"};page.setData=v=>Object.assign(page.data,v);
await page.detail("test-task");
const wxml=read("apps/miniapp/pages/inventory-count/index.wxml");
const row=wxml.slice(wxml.indexOf('wx:for="{{lines}}"'), wxml.indexOf('<block wx:if="{{mayRecord}}">'));
const binding=/实物层编号：<text[^>]*>{{line\.([a-zA-Z]+)}}<\/text>/.exec(row)?.[1];
assert.equal(binding,"sourceLayerId");
assert.deepEqual(Array.from(page.data.lines,l=>l[binding]),ids);
assert.ok(!page.data.item.reporting);
console.log("PASS: compiled Web blind-count rows and actual native Page detail/binding distinguish both same-lot layers.");
