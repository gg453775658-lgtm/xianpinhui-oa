<script setup lang="ts">
import{ref,computed,onMounted,onUnmounted,watch}from 'vue';import{api,decimal}from './api.js';import{friendly}from './ScopedCommand';
interface Source{id:string;postedAt:string;dispatchedBaseQtyE3:string;status:string}
interface Row {position:number;skuName:string;baseUnitName:string;manufacturerName:string;manufacturerNameBasis:"FROZEN_EXPECTED_MATCH"|"CURRENT_MASTER_NOT_SNAPSHOT";batchNo:string;productionDate:string;expiryExclusive:string;baseQtyE3:string}
interface Preview {previewKind:"INTERNAL_SOFTWARE_PREVIEW";notFormalDeliveryDocument:true;formalNumberIssued:false;printerReceiptAvailable:false;header:{projectName:string;customerName:string;warehouseName:string;plannedDeliveryDate:string;businessDate:string;postedAt:string;dispatchStatus:string;deliveryOutcomeStatus?:string;returnStatus?:string;dispatchedBaseQtyE3:string};rows:Row[];}
const p=defineProps<{base:string}>(),emit=defineEmits<{expired:[]}>();const ab=new AbortController(),sources=ref<Source[]>([]),selection=ref(''),cursor=ref(''),busy=ref(false),err=ref(''),preview=ref<Preview|null>(null),paper=ref<'A4'|'3copy'>('A4');const pageSize=computed(()=>paper.value==='A4'?20:8);const chunks=computed(()=>{const result:Row[][]=[];if(preview.value)for(let i=0;i<preview.value.rows.length;i+=pageSize.value)result.push(preview.value.rows.slice(i,i+pageSize.value));return result;});
const safe=(v:unknown)=>typeof v==='string'&&!/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.test(v)?v:'未提供';
async function run(fn:()=>Promise<void>){if(busy.value)return;busy.value=true;err.value='';try{await fn();}catch(e){if(!ab.signal.aborted){if((e as {status?:number}).status===401)emit('expired');else err.value=friendly(e);}}finally{if(!ab.signal.aborted)busy.value=false;}}
async function list(more=false){const r=await api(p.base+'/dispatches?limit=25'+(more&&cursor.value?'&after='+cursor.value:''),{signal:ab.signal});if(!Array.isArray(r.items)||!/^\d+$/.test(r.total))throw Error('未取得真实发运目录。');if(ab.signal.aborted)return;sources.value=more?sources.value.concat(r.items):r.items;cursor.value=r.items.length===25&&BigInt(sources.value.length)<BigInt(r.total)?r.items.at(-1).id:'';}
let pendingPreview: AbortController | null = null;
function invalidatePaper(){
  if(pendingPreview){pendingPreview.abort();pendingPreview=null;busy.value=false;}
  preview.value=null;err.value='';
}
watch(selection,invalidatePaper,{flush:'sync'});
async function read(){
  if(busy.value)return;
  const source=selection.value;
  if(!sources.value.some(x=>x.id===source))return;
  const request=new AbortController();
  pendingPreview=request;busy.value=true;preview.value=null;err.value='';
  try{
    const r=await api(p.base+'/dispatches/'+source+'/print-preview',{signal:request.signal});
    if(request.signal.aborted)return;
    if(r.previewKind!=="INTERNAL_SOFTWARE_PREVIEW"||r.notFormalDeliveryDocument!==true||r.formalNumberIssued!==false||r.printerReceiptAvailable!==false||!r.header||!Array.isArray(r.rows)||!r.rows.length||r.rows.some((x:Row)=>!/^\d+$/.test(x.baseQtyE3)||!["FROZEN_EXPECTED_MATCH","CURRENT_MASTER_NOT_SNAPSHOT"].includes(x.manufacturerNameBasis))||r.rows.some((x:Row)=>x.baseUnitName!==r.rows[0].baseUnitName)||sum(r.rows)!==r.header.dispatchedBaseQtyE3)throw Error('未取得并核对受控非正式纸面投影。');
    preview.value=r;
  }catch(e){
    if(!request.signal.aborted){
      if((e as {status?:number}).status===401)emit('expired');else err.value=friendly(e);
    }
  }finally{
    if(pendingPreview===request){pendingPreview=null;busy.value=false;}
  }
}
function sum(rows:Row[]){return rows.reduce((a,r)=>a+BigInt(r.baseQtyE3),0n).toString();}
function printSheet(){if(preview.value&&!busy.value)window.print();}
onMounted(()=>run(()=>list()));onUnmounted(()=>{ab.abort();pendingPreview?.abort();pendingPreview=null;});
</script><template><section class="panel accent"><div class="panel-header"><h3 class="panel-title">送货单 · 软件打印预览</h3></div><div class="panel-body fields"><p>只读取已正式发运事实。此界面不是正式 DLV 冻结凭证、首次打印登记或补打审计；不调用硬件打印机，不触发库存或资金。</p><div class="filters"><label>已发运来源<select class="input" v-model="selection"><option value="">请选择真实发运来源</option><option v-for="(s,i) in sources" :key="s.id" :value="s.id">本页记录 {{i+1}} · {{s.postedAt}} · 实发 {{decimal(s.dispatchedBaseQtyE3,3)}} · {{s.status}}</option></select></label><button v-if="cursor" class="btn" :disabled="busy" @click="run(()=>list(true))">下一批发运来源</button><button class="btn" @click="read" :disabled="busy||!selection">生成受权纸面预览</button><label>纸张<select v-model="paper" class="input"><option value="A4">A4 · 20明细/页</option><option value="3copy">三联针式试排 · 8明细/页（待实纸）</option></select></label><button v-if="preview" :disabled="busy" class="btn btn-primary" @click="printSheet">系统软件打印／保存PDF</button></div><p class="alert-bar alert-warn" role="alert" v-if="err">{{err}}</p>
<div v-if="preview" class="delivery-paper" :class="{'paper-narrow':paper==='3copy'}"><article v-for="(rows,i) in chunks" :key="i" class="delivery-sheet"><header><h2>广西鲜品荟供应链服务有限公司</h2><h3>【内部软件预览·非正式送货凭证】 · [示例]</h3><strong class="not-official">内部核对预览，不作结算、签收或首次正式打印凭证</strong></header><p>发运：{{safe(preview.header.dispatchStatus)}} · 第{{i+1}}页／共{{chunks.length}}页</p><p>项目：{{safe(preview.header.projectName)}} · 客户：{{safe(preview.header.customerName)}} · 发货仓：{{safe(preview.header.warehouseName)}} · 发运日期：{{safe(preview.header.businessDate)}}；计划配送 {{safe(preview.header.plannedDeliveryDate)}} · 实际过账 {{safe(preview.header.postedAt)}}；交付 {{safe(preview.header.deliveryOutcomeStatus)}} · 返仓 {{safe(preview.header.returnStatus)}}</p><table><thead><tr><th>序号</th><th>商品／单位</th><th>实批厂家／批号</th><th>生产日／失效界</th><th>发出数量</th><th>实签手写</th><th>拒收手写</th></tr></thead><tbody><tr v-for="r in rows" :key="r.position"><td>{{r.position}}</td><td>{{safe(r.skuName)}} / {{safe(r.baseUnitName)}}</td><td>{{safe(r.manufacturerName)}}<small v-if="r.manufacturerNameBasis==='CURRENT_MASTER_NOT_SNAPSHOT'">（当前厂家档案名称，非历史快照）</small> / {{safe(r.batchNo)}}</td><td>{{safe(r.productionDate)}} / {{safe(r.expiryExclusive)}}（不含）</td><td class="qty">{{decimal(r.baseQtyE3,3)}}</td><td></td><td></td></tr><tr v-if="i===chunks.length-1&&rows.length<pageSize"><td colspan="7">*** 以下空白（共 {{preview.rows.length}} 条批次明细）***</td></tr></tbody></table><p>本页实发小计：{{decimal(sum(rows),3)}} {{safe(rows[0].baseUnitName)}}<strong v-if="i===chunks.length-1">　整单实发量：{{decimal(preview.header.dispatchedBaseQtyE3,3)}} {{safe(rows[0].baseUnitName)}}</strong></p><p>本预览仅印实际发运明细。未冻结的金额、地址、正式票号不打印。出库仅代表发运在途，最终结算按真实验收签收过账；短少或拒收须现场注明并双签，拒收货品随车退回隔离复检。</p><footer v-if="i===chunks.length-1">制单：________　仓库复核发运：________　配送司机：________　客户签章／日期：________</footer><footer v-else>（接下页，末页签章位置保留）</footer></article></div></div></section></template>
<style>
.delivery-paper{margin:1rem auto;color:#000;background:white;max-width:210mm}.delivery-sheet{box-sizing:border-box;padding:12mm;border:1px solid #000;color:black;background:white}.delivery-sheet header{text-align:center}.not-official{display:inline-block;border:2pt solid black;padding:2mm;font-weight:700}.delivery-sheet table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9pt;overflow-wrap:anywhere}.delivery-sheet th,.delivery-sheet td{color:black;background:white;border:1pt solid black;padding:1.5mm;font-variant-numeric:tabular-nums}.delivery-sheet th{border-bottom:2pt solid black}.delivery-sheet .qty{text-align:right}.delivery-sheet footer{margin-top:6mm}.paper-narrow .delivery-sheet{padding:6mm 8mm}.delivery-sheet tr{break-inside:avoid;page-break-inside:avoid}
@page deliveryA4{size:A4 portrait;margin:12mm}
@page deliveryPin{size:241mm 140mm;margin:6mm 8mm}
@media print{
  /* Named pages must remain in the normal document flow. Absolutely placed
     paper is ignored by Chromium's page selection; do not reintroduce it. */
  body:has(.delivery-paper) *:not(.delivery-paper):not(.delivery-paper *):not(:has(.delivery-paper)){display:none!important}
  html:has(.delivery-paper),body:has(.delivery-paper),
  body :has(.delivery-paper),.delivery-paper{
    display:block!important;position:static!important;float:none!important;
    width:auto!important;max-width:none!important;height:auto!important;min-height:0!important;
    margin:0!important;padding:0!important;border:0!important;
    overflow:visible!important;background:#fff!important;box-shadow:none!important
  }
  .delivery-paper,.delivery-paper *{visibility:visible;color:#000!important;background:#fff!important;box-shadow:none!important}
  .delivery-sheet{page:deliveryA4;padding:0;border:0;break-after:page;page-break-after:always}
  .paper-narrow .delivery-sheet{page:deliveryPin;padding:0}
  .delivery-sheet:last-child{break-after:auto;page-break-after:auto}
  .delivery-sheet{font-size:9pt;line-height:1.15}
  .delivery-sheet h2{font-size:14pt;line-height:1.1;margin:0 0 1mm}
  .delivery-sheet h3{font-size:11pt;line-height:1.1;margin:0 0 1mm}
  .delivery-sheet .not-official{font-size:9pt;padding:.6mm 1mm}
  .delivery-sheet p{margin:1.2mm 0;line-height:1.15}
  .delivery-sheet footer{margin-top:3mm;font-size:9pt}
  .delivery-sheet th,.delivery-sheet td{padding:.6mm 1mm;line-height:1.15;vertical-align:top;font-size:9pt}
  .delivery-sheet th:nth-child(1){width:5%}
  .delivery-sheet th:nth-child(2){width:19%}
  .delivery-sheet th:nth-child(3){width:27%}
  .delivery-sheet th:nth-child(4){width:19%}
  .delivery-sheet th:nth-child(5){width:10%}
  .delivery-sheet th:nth-child(6),.delivery-sheet th:nth-child(7){width:10%}
  .paper-narrow .delivery-sheet{font-size:8.5pt}
  .paper-narrow .delivery-sheet h2{font-size:12pt}
  .paper-narrow .delivery-sheet h3{font-size:10pt}
  .paper-narrow .delivery-sheet th,.paper-narrow .delivery-sheet td,.paper-narrow .delivery-sheet footer{font-size:8.5pt}
  .paper-narrow .delivery-sheet .not-official{font-size:8.5pt}
  .delivery-sheet tr{break-inside:avoid;page-break-inside:avoid}
}
</style>
