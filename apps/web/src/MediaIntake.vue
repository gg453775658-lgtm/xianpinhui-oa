<script setup lang="ts">
import {ref,onMounted,onUnmounted,computed} from 'vue';
import {api,decimal} from './api.js';
import {pageOptions,scaled,type Pick} from './order-entry';
import {draftWrite} from './draft-client';
import {friendly} from './ScopedCommand';
const props=defineProps<{pid:string;wid:string;uid:string;image:boolean}>(), emit=defineEmits<{expired:[]}>();
const base='/api/v1/'+(props.image?'smart':'delivery')+'/projects/'+props.pid+'/'+(props.image?'image-intake':'file-intake');
const master='/api/v1/core/master/projects/'+props.pid+'/',ab=new AbortController();
type Row={ref:string;raw:string;physical:number|null;region:number[]|null;corrected:string;action:string;reason:string;sku:string;unit:string;qty:string};
const customers=ref<Pick[]>([]),skus=ref<Pick[]>([]),units=ref<Record<string,Pick[]>>({}),customer=ref(''),day=ref(''),external=ref(''),namespace=ref('');
const task=ref(''),version=ref(''),type=ref(''),source=ref(''),rows=ref<Row[]>([]),headers=ref<string[]>([]),status=ref(''),manual=ref(''),size=ref<number[]>([]);
const loaded=ref(false),busy=ref(false),err=ref(''),ticket=ref(''),ack=ref(false),gross=ref(''),receipt=ref(''),imgSrc=computed(()=>props.image&&source.value?'data:'+type.value+';base64,'+source.value:'');
function reset(){ticket.value='';ack.value=false;gross.value='';}
async function run(fn:()=>Promise<void>){if(busy.value)return;busy.value=true;err.value='';try{await fn();}catch(e){if(!ab.signal.aborted){if((e as {status?:number}).status===401)emit('expired');else err.value=e instanceof Error&&!(e as {status?:number}).status?e.message:friendly(e);}}finally{busy.value=false;}}
const options=(p:string)=>pageOptions(master+p,api,ab.signal);
onMounted(()=>run(async()=>{[customers.value,skus.value]=await Promise.all([options('customers'),options('skus')]);}));
onUnmounted(()=>{ab.abort();source.value='';});
async function file(e:Event){const f=(e.target as HTMLInputElement).files?.[0];source.value='';if(!f)return;await run(async()=>{
 if(!f.size||f.size>(props.image?4194304:262144))throw Error('图片限 4 MiB，CSV 限 256 KiB。');
 if(props.image&&!['image/png','image/jpeg'].includes(f.type))throw Error('仅支持 PNG/JPEG。');
 type.value=props.image?f.type:'text/csv';source.value=await new Promise<string>((yes,no)=>{const reader=new FileReader();reader.onerror=()=>no(Error('原件读取失败。'));reader.onload=()=>yes(String(reader.result).split(',')[1]||'');reader.readAsDataURL(f);});
});}
async function fetchTask(){
 const r=await api(base+'/'+task.value+'/'+version.value,{signal:ab.signal});if(r.customerId!==customer.value||r.warehouseId!==props.wid)throw Error('范围已变，请重新进入。');
 source.value=r.originalBase64;type.value=r.mediaType;loaded.value=true;headers.value=r.candidate.headers||[];size.value=r.candidate.size||[];status.value=r.candidate.status;
 rows.value=r.candidate.rows.map((x:Row)=>({...x,action:'',corrected:x.raw,reason:'',sku:'',unit:'',qty:''}));reset();
}
async function capture(revise=false){await run(async()=>{
 if(task.value&&!loaded.value&&!revise){await fetchTask();return;}
 if(!customer.value||!source.value)throw Error('请选择实际客户并上传本人有权处理的原件。');
 const body={customerId:customer.value,warehouseId:props.wid,originalBase64:source.value,mediaType:type.value,namespace:external.value?namespace.value||null:null,externalRef:external.value||null,supersedes:revise?{id:task.value,version:version.value}:null,
 ...(revise?{manualRows:manual.value.split('\n').map(s=>s.trim()).filter(Boolean).map(text=>({text,region:[0,0,...size.value]}))}:{})};
 const result=await draftWrite(base,props.uid,body,x=>typeof x.id==='string'&&x.orderCreated===false);task.value=result.id;version.value=result.version;loaded.value=false;await fetchTask();
});}
async function changeSku(r:Row){r.unit='';reset();if(!r.sku||units.value[r.sku])return;await run(async()=>{units.value[r.sku]=await options('skus/'+r.sku+'/units');});}
async function review(){await run(async()=>{reset();if(!day.value)throw Error('请选择配送日期。');
 const decisions=rows.value.map(r=>{if(!r.action||!r.reason.trim())throw Error('每行须选择处置并填写核对依据。');const keep=r.action==='KEEP',u=(units.value[r.sku]||[]).find(x=>x.id===r.unit);
 if(keep&&(!r.sku||!u?.unitVersion))throw Error('请核对正式商品和当前单位版本。');return {ref:r.ref,action:r.action,corrected:r.corrected,reason:r.reason,skuId:keep?r.sku:null,unitId:keep?r.unit:null,unitVersion:keep?u!.unitVersion:null,qtyE3:keep?scaled(r.qty,3):null};});
 const v=await api(base+'/'+task.value+'/review',{method:'POST',body:{version:version.value,deliveryDate:day.value,decisions},signal:ab.signal});ticket.value=v.fingerprint;gross.value=v.plan.grossCents;
});}
async function confirmDraft(){await run(async()=>{if(!ticket.value||!ack.value)return;const v=await draftWrite(base+'/'+task.value+'/confirm',props.uid,{version:version.value,fingerprint:ticket.value,totalsChecked:true,reviewedLineRefs:rows.value.map(r=>r.ref)},x=>x.status==='DRAFT'&&typeof x.id==='string');receipt.value=v.id;});}
</script>
<template><section class="panel"><div class="panel-header"><h3>{{image?'图片订单 · 本地识别与人工核对':'文件录单 · 通用 UTF-8 CSV'}}</h3></div>
<div class="panel-body fields"><p>仅保存至本项目。识别和源金额不代替报价；确认只生成普通草稿。</p><p role="alert" v-if="err">{{err}}</p>
<fieldset :disabled="busy||!!receipt"><label>实际客户<select v-model="customer" :disabled="!!task" class="input"><option value="">选择客户</option><option v-for="c in customers" :key="c.id" :value="c.id">{{c.name||c.code}}</option></select></label>
<template v-if="!image"><label>稳定来源名称<input v-model.trim="namespace" :disabled="!!task"></label><label>外部单号（无号留空）<input v-model.trim="external" :disabled="!!task"></label></template>
<input v-if="!task" type="file" :accept="image?'image/jpeg,image/png':'.csv,text/csv'" @change="file"><button v-if="!loaded" @click="capture(false)">读取并预览原件</button>
<template v-if="loaded"><p>原件版本 {{version}} · {{status}}</p><img v-if="imgSrc" :src="imgSrc" alt="本次授权上传的订单原图" style="max-width:100%;max-height:40vh;object-fit:contain">
<p v-if="headers.length">原文件列：{{headers.join(' ｜ ')}}</p>
<details v-if="image"><summary>逐行手抄原图（替代本版候选）</summary><p>每行一项，按整页来源定位，保存新版本，不会覆盖旧原件。</p><textarea v-model="manual"></textarea><button :disabled="!manual.trim()" @click="capture(true)">保存人工转写版本</button></details>
<label>配送日期<input type="date" v-model="day" @input="reset"></label>
<article v-for="r in rows" :key="r.ref" class="card" @input="reset" @change="reset"><strong>{{r.physical?'源行 '+r.physical:'原图区域 '+r.region?.join(', ')}}</strong><p>{{r.raw}}</p>
<label>人工纠偏<input v-model="r.corrected"></label><select v-model="r.action"><option value="">逐行处置</option><option value="KEEP">保留商品</option><option value="NOTE">仅备注</option><option value="DROP">剔除</option></select>
<template v-if="r.action==='KEEP'"><label>商品<select v-model="r.sku" @change="changeSku(r)"><option value="">请选择</option><option v-for="s in skus" :key="s.id" :value="s.id">{{s.name||s.code}}</option></select></label>
<label>单位<select v-model="r.unit"><option value="">请选择</option><option v-for="u in units[r.sku]||[]" :key="u.id" :value="u.id">{{u.name||u.code}} · v{{u.unitVersion}}</option></select></label><label>实际数量<input v-model="r.qty" inputmode="decimal"></label></template>
<label>核对依据<input v-model.trim="r.reason"></label></article>
<button v-if="rows.length" @click="review">按正式价格重新报价</button><template v-if="ticket"><p>含税合计 {{decimal(gross,2)}} 元</p><label><input type="checkbox" v-model="ack">已逐行核对原件及系统金额</label><button :disabled="!ack" @click="confirmDraft">确认生成普通草稿</button></template></template></fieldset><p v-if="receipt">已生成草稿：{{receipt}}。未审批、出库或记账。</p></div></section></template>
