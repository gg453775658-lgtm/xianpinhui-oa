<script setup lang="ts">
import { computed } from 'vue';
import type { EvidenceRecord } from './evidence-client';
import { expiryBand, reviewPending, expiryLabels, type EvidenceFilter } from './evidence-reminders';
const p=defineProps<{items:EvidenceRecord[], businessDay:string, filter:EvidenceFilter, busy:boolean, partial:boolean}>();
const emit=defineEmits<{filter:[value:EvidenceFilter]}>();
const filters:EvidenceFilter[]=['ALL','REVIEW','EXPIRED','D7','D15','D30','UNKNOWN','FUTURE','LATER'];
const counts=computed(()=>Object.fromEntries(filters.map(key=>[key,p.items.filter(row=>key==='ALL'||(key==='REVIEW'?reviewPending(row):expiryBand(row,p.businessDay)===key)).length])));
</script>
<template>
  <section aria-label="厂家资质期限与审核待办">
    <h4>食安资料待办</h4>
    <p class="muted">以服务器业务日期 {{businessDay || '待读取'}} 计算距失效日；仅反映取得的最新授权档案，不代表证照、批次或食品已获放行。</p>
    <p v-if="partial" role="status">仅统计已加载 {{items.length}} 条，仍有后续记录或分页尚待重新核对。</p>
    <p v-else class="muted">已加载本次查询的 {{items.length}} 条；最新事实以刷新为准。</p>
    <div class="filters" aria-label="筛选已加载的档案">
      <button class="btn" v-for="key in filters" :key="key" :disabled="busy" :aria-pressed="filter===key" @click="emit('filter',key)">
        {{expiryLabels[key]}} {{counts[key]}}
      </button>
    </div>
  </section>
</template>
