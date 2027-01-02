<script setup>
import {ref,onBeforeUnmount} from 'vue';
import {api,messageFor,decimal} from './api.js';
const p=defineProps({base:{type:String,required:true}}),emit=defineEmits(['expired','receipt']);
const fromDay=ref(''),throughDay=ref(''),supplierId=ref(''),expanded=ref(false),busy=ref(false),error=ref(''),result=ref(null);
const controller=new AbortController();
function loadClear(){result.value=null;error.value='';}
async function load(){
 if(busy.value||!fromDay.value||!throughDay.value)return;
 loadClear();busy.value=true;
 try{
  const query=new URLSearchParams({fromDay:fromDay.value,throughDay:throughDay.value});if(supplierId.value.trim())query.set('supplierId',supplierId.value.trim());
  const r=await api(p.base+'/supplier-receipt-performance?'+query.toString(),{signal:controller.signal});
  if(controller.signal.aborted)return;
  if(typeof r?.dataComplete!=='boolean'||!Array.isArray(r.items)||typeof r.asOfBusinessDay!=='string')throw Error('无法确认统计结果。');
  result.value=r;
 }catch(e){if(!controller.signal.aborted){if(e.status===401)emit('expired');else error.value=e.status===undefined?'无法确认统计结果，请刷新重试。':messageFor(e);}}
 finally{if(!controller.signal.aborted)busy.value=false;}
}
function ratio(n,d){return d===0?'无样本':String(n)+' / '+String(d);}
onBeforeUnmount(()=>controller.abort());
</script>
<template><section class="panel accent">
 <div class="panel-header"><h3 class="panel-title">供应商到货与验收事实</h3><button class="btn" @click="expanded=!expanded">{{expanded?'收起':'查看统计'}}</button></div>
 <div v-if="expanded" class="panel-body fields">
  <p>比较实际登记日与原审批采购计划日期，不是合同准时率。只统计已确认实际到货及正式审批处置，非评分、非食品安全认证。</p>
  <div class="filters">
   <label>开始登记日<input class="input" type="date" v-model="fromDay" :disabled="busy" @change="loadClear"/></label>
   <label>结束登记日<input class="input" type="date" v-model="throughDay" :disabled="busy" @change="loadClear"/></label>
   <label>供应商编号（选填）<input class="input" v-model.trim="supplierId" :disabled="busy" @input="loadClear"/></label>
   <button class="btn btn-primary" @click="load" :disabled="busy||!fromDay||!throughDay||fromDay>throughDay">查询</button>
  </div>
  <p v-if="busy" role="status">读取同一项目仓的已确认事实…</p><p v-if="error" role="alert" class="alert-bar alert-warn">{{error}}</p>
  <template v-if="result">
   <p>登记区间 {{result.scope.fromDay}} 至 {{result.scope.throughDay}}；核对业务日 {{result.asOfBusinessDay}}</p>
   <p v-if="!result.dataComplete" role="alert" class="alert-bar alert-warn">统计范围过大或事实尚不能完整核对。没有返回截取合计，请缩短区间重新查询。</p>
   <p v-else-if="!result.items.length">N = 0，无实际确认到货样本。</p>
   <template v-else v-for="g in result.items" :key="g.supplierId">
    <h4>{{g.frozenName}}（{{g.supplierId}}）</h4>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>统计指标</th><th>分子／分母</th></tr></thead><tbody>
      <tr><td>已确认到货单（其中有计划日期）</td><td>{{ratio(g.planDateKnownDocumentsN,g.confirmedArrivalDocumentsN)}}</td></tr>
      <tr><td>计划日内／当天登记</td><td>{{ratio(g.atOrBeforePlanN,g.planDateKnownDocumentsN)}}</td></tr>
      <tr><td>晚登记</td><td>{{ratio(g.afterPlanN,g.planDateKnownDocumentsN)}}</td></tr>
      <tr><td>已完成处置拆分（独立于到货单数）</td><td>{{ratio(g.completedDispositionSplitN,g.confirmedSplitN)}}</td></tr>
      <tr><td>全量获批合格（已完成处置中）</td><td>{{ratio(g.fullyApprovedQualifiedSplitN,g.completedDispositionSplitN)}}</td></tr>
      <tr><td>含立即拒收</td><td>{{ratio(g.withImmediateRejectN,g.confirmedSplitN)}}</td></tr>
      <tr><td>含后续拒收</td><td>{{ratio(g.withLaterRejectN,g.confirmedSplitN)}}</td></tr>
      <tr><td>含获批隔离</td><td>{{ratio(g.withApprovedQuarantineN,g.confirmedSplitN)}}</td></tr>
      <tr><td>仍有暂收待核</td><td>{{ratio(g.pendingDispositionSplitN,g.confirmedSplitN)}}</td></tr>
    </tbody></table></div>
    <p class="muted">同一拆分可能同时含拒收、隔离和暂收，不能将这些指标相加。</p>
    <details><summary>商品／基础单位数量（不同单位不混加）</summary>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>商品 / 基础单位编号</th><th>实际到货</th><th>立即拒收</th><th>暂收</th><th>获批合格</th><th>获批隔离</th><th>后续拒收</th><th>待核</th></tr></thead>
     <tbody><tr v-for="u in g.units" :key="u.skuId+':'+u.baseUnitId+':'+u.baseUnitVersion">
     <td>{{u.skuId}}<br>{{u.baseUnitId}} · v{{u.baseUnitVersion}}</td><td>{{decimal(u.arrivedBaseQtyE3,3)}}</td><td>{{decimal(u.immediateRejectedBaseQtyE3,3)}}</td><td>{{decimal(u.temporaryCustodyBaseQtyE3,3)}}</td><td>{{decimal(u.approvedQualifiedBaseQtyE3,3)}}</td><td>{{decimal(u.approvedQuarantineBaseQtyE3,3)}}</td><td>{{decimal(u.approvedRejectedBaseQtyE3,3)}}</td><td>{{decimal(u.remainingTemporaryBaseQtyE3,3)}}</td></tr></tbody>
    </table></div></details>
    <details><summary>核对原始确认到货单（{{g.confirmedArrivalDocumentsN}}）</summary>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>采购单及审批内容版本</th><th>原供应商名称</th><th>计划 / 实际登记</th><th>拆分数</th><th>原到货单及确认版本</th></tr></thead><tbody>
    <tr v-for="d in g.documents" :key="d.receiptId+':'+d.contentVersion"><td>{{d.poId}} · v{{d.approvedPoContentVersion}}</td><td>{{d.frozenName}}</td><td>{{d.plannedDay||'无计划日样本'}} / {{d.captureDay}}</td><td>{{d.splitN}}</td><td><button class="btn" @click="emit('receipt',d.receiptId)">查看 {{d.receiptId}} · v{{d.contentVersion}}</button></td></tr>
    </tbody></table></div></details>
   </template>
  </template>
 </div>
</section></template>
