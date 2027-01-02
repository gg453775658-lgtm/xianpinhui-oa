<script setup lang="ts">
// WEB-09 read-only candidate. Must be mounted solely in explicitly authorised fixture UI.
import { ref, watch, onBeforeUnmount } from 'vue';
import { api, messageFor } from '../../api.js';
const props=defineProps<{pid:string;wid:string;skuId:string;skuLabel?:string}>();
const emit=defineEmits<{expired:[]}>();
type Qty=string|null;
type Row={saleId:string;saleLineId:string;skuId:string;baseUnitId:string;plannedDeliveryDate:string;approvedBaseQtyE3:string;heldBaseQtyE3:string;dispatchedBaseQtyE3:string;remainingBaseQtyE3:string;policyState:string;coverageState:string;verifiedCandidateCoverageBaseQtyE3:Qty;knownDemandUncoveredBaseQtyE3:Qty};
const summaryFields=[['approvedBaseQtyE3','已批准订单量'],['dispatchedBaseQtyE3','已实际发运'],['heldBaseQtyE3','账面预留'],['remainingBaseQtyE3','未预留需求'],['knownDemandUnheldBaseQtyE3','已核需求'],['reviewRequiredUnheldBaseQtyE3','待核需求'],['verifiedCandidateCoverageBaseQtyE3','已核库存候选覆盖'],['knownDemandUncoveredBaseQtyE3','已核需求未被已核库存覆盖'],['quarantineBaseQtyE3','隔离（禁抵扣）'],['stockReviewRequiredBaseQtyE3','库存待核（禁抵扣）'],['confirmedInboundBaseQtyE3','确认准点未到货'],['netPurchaseGapBaseQtyE3','净采购缺口']] as const;
type Key=typeof summaryFields[number][0];
type Board={scope:{projectId:string;warehouseId:string;skuId:string;baseUnitId:string;throughDay:string};asOfBusinessDay:string;checkedAtUTC:string;calculationState:'COMPLETE'|'REVIEW_REQUIRED'|'INCOMPLETE';supplyState:'UNCONFIRMED';summary:Record<Key,Qty>;rows:Row[]};
const throughDay=ref(''),board=ref<Board|null>(null),busy=ref(false),err=ref('');
let seq=0,request:AbortController|undefined;
function clear(){seq++;request?.abort();request=undefined;board.value=null;busy.value=false;err.value='';}
watch(()=>[props.pid,props.wid,props.skuId],clear,{flush:'sync'});
watch(throughDay,clear,{flush:'sync'});
onBeforeUnmount(clear);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const date=/^\d{4}-\d{2}-\d{2}$/;
const qty=(v:unknown):v is Qty=>v===null||typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v);
const levels:Record<string,string>={COMPLETE:'已完成当前读核验',REVIEW_REQUIRED:'存在待核项',INCOMPLETE:'数据未能完整核实',VALID:'当前策略有效',UNCONFIGURED:'未配置效期策略',NO_UNHELD_DEMAND:'无未预留需求',VERIFIED_CANDIDATE:'已核候选覆盖'};
function amount(v:Qty){if(v===null)return '待核';const s=v.padStart(4,'0');return s.slice(0,-3)+'.'+s.slice(-3);}
async function refresh(){
 if(busy.value||![props.pid,props.wid,props.skuId].every(v=>uuid.test(v))||!date.test(throughDay.value))return;
 clear();const k=seq,controller=new AbortController();request=controller;busy.value=true;
 const pid=props.pid,wid=props.wid,sku=props.skuId,day=throughDay.value;
 try{
  const d:Board=await api('/api/v1/delivery/projects/'+pid+'/warehouses/'+wid+'/demand-board?skuId='+sku+'&throughDay='+day,{signal:controller.signal});
  if(k!==seq||controller.signal.aborted)return;
  if(!d?.scope||d.scope.projectId!==pid||d.scope.warehouseId!==wid||d.scope.skuId!==sku||d.scope.throughDay!==day||!uuid.test(d.scope.baseUnitId)||!date.test(d.asOfBusinessDay)||!Number.isFinite(Date.parse(d.checkedAtUTC))||!['COMPLETE','REVIEW_REQUIRED','INCOMPLETE'].includes(d.calculationState)||d.supplyState!=='UNCONFIRMED'||!d.summary||!summaryFields.every(([f])=>qty(d.summary[f]))||d.summary.confirmedInboundBaseQtyE3!==null||d.summary.netPurchaseGapBaseQtyE3!==null||!Array.isArray(d.rows)||d.rows.length>200)throw Error('返回的范围或候选字段未经确认。');
  if(d.rows.some(r=>r.skuId!==sku||r.baseUnitId!==d.scope.baseUnitId||!uuid.test(r.saleId)||!uuid.test(r.saleLineId)||!date.test(r.plannedDeliveryDate)||r.plannedDeliveryDate>day||![r.approvedBaseQtyE3,r.heldBaseQtyE3,r.dispatchedBaseQtyE3,r.remainingBaseQtyE3].every(x=>x!==null&&qty(x))||!qty(r.verifiedCandidateCoverageBaseQtyE3)||!qty(r.knownDemandUncoveredBaseQtyE3)))throw Error('订单行范围未能核实。');
  if(d.calculationState==='INCOMPLETE'&&(d.rows.length||summaryFields.some(([f])=>d.summary[f]!==null)))throw Error('不完整快照不得给出数量。');
  board.value=d;
 }catch(e){if(k===seq&&!controller.signal.aborted){board.value=null;if((e as {status?:number}).status===401)emit('expired');else err.value=(e as {status?:number}).status===undefined?'需求快照暂无法核实，请重新查询。':messageFor(e);}}
 finally{if(k===seq)busy.value=false;}
}
</script>
<template>
  <section class="panel accent">
    <div class="panel-header"><h3 class="panel-title">销售需求与备货覆盖 · WEB-09 <span class="demo-tag">[隔离夹具]</span></h3><span class="badge badge-info">只读候选 · 非净采购缺口</span></div>
    <div class="panel-body fields">
      <div class="alert-bar alert-warn">只核当前已批准未完全发运订单。当前资格与交期效期核验不保证未来可用；采购计划不等于确认准点到货，不计算净采购缺口，不生成采购任务。</div>
      <div class="filters">
        <span>当前获权项目 {{ pid }}</span><span>仓 {{ wid }}</span><span>商品 {{ skuLabel || skuId }}</span>
        <label>需求截止日（含当日与逾期未发运） <input type="date" v-model="throughDay" /></label>
        <button class="btn btn-primary" :disabled="!throughDay || busy" @click="refresh">{{busy?'核对真实快照…':'重新查询备货覆盖'}}</button>
      </div>
      <p v-if="err" role="alert" class="alert-bar alert-danger">{{err}}</p>
      <template v-if="board">
        <div :class="['alert-bar',board.calculationState==='COMPLETE'?'alert-info':'alert-warn']">
          <strong>{{levels[board.calculationState]}}</strong> · 服务器业务日 {{board.asOfBusinessDay}} · 查询时间 {{board.checkedAtUTC}} · 数量为商品基础单位
        </div>
        <div class="table-wrap"><table class="data-table"><thead><tr><th v-for="[key,label] in summaryFields" :key="key">{{label}}</th></tr></thead>
          <tbody><tr><td v-for="[key] in summaryFields" :key="key" class="num">{{amount(board.summary[key])}}</td></tr></tbody>
        </table></div>
        <p v-if="board.calculationState==='INCOMPLETE'" class="muted">扫描或原始证据未能完整核实。本次不提供部分合计或零缺口。</p>
        <p v-else-if="!board.rows.length" class="muted">本范围没有已批准、未完全发运的订单行。</p>
        <div v-else class="table-wrap"><table class="data-table"><thead><tr><th>实际销售单 / 原行编号</th><th>计划交期</th><th>已批数量</th><th>已实发</th><th>账面预留</th><th>未预留需求</th><th>策略 / 核验状态</th><th>已核库存覆盖</th><th>已核需求未覆盖</th></tr></thead>
          <tbody><tr v-for="r in board.rows" :key="r.saleLineId" :class="r.coverageState==='REVIEW_REQUIRED'?'row-warn':''">
            <td class="word-break">{{r.saleId}}<br/>{{r.saleLineId}}</td><td>{{r.plannedDeliveryDate}}</td>
            <td class="num">{{amount(r.approvedBaseQtyE3)}}</td><td class="num">{{amount(r.dispatchedBaseQtyE3)}}</td><td class="num">{{amount(r.heldBaseQtyE3)}}</td><td class="num">{{amount(r.remainingBaseQtyE3)}}</td>
            <td>{{levels[r.policyState] || '待核'}} / {{levels[r.coverageState] || '待核'}}</td><td class="num">{{amount(r.verifiedCandidateCoverageBaseQtyE3)}}</td><td class="num">{{amount(r.knownDemandUncoveredBaseQtyE3)}}</td>
          </tr></tbody></table></div>
      </template>
    </div>
  </section>
</template>
