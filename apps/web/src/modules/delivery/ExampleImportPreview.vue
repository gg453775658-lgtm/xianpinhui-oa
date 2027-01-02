<script setup lang="ts">
// Standalone 04-D candidate. NOT registered in app or menu; parent must enforce a future approved capability.
import { ref, onBeforeUnmount, computed } from 'vue';
import { exampleHeaders, preview, readExampleCsv, sample, type Headers } from './example-import';
const fields = Object.entries(exampleHeaders) as [keyof Headers, string][];
const columns = ref<string[]>([]);
const mapped = ref<Headers>({ ...exampleHeaders });
const name = ref('');
const err = ref('');
const busy = ref(false);
const result = ref<Awaited<ReturnType<typeof preview>> | null>(null);
const accepted = ref(false);
const ready = computed(() => accepted.value && columns.value.length > 0 && !!bytes && fields.every(([key]) => columns.value.includes(mapped.value[key])));
const known: { identity: string; digest: string }[] = [];
let bytes: ArrayBuffer|null = null, generation = 0;
const labels: Record<string,string> = {
  BLOCKED:'预检阻断', SEEN_VERSION:'重复候选', CHANGED_SOURCE:'原单内容已变化', NEW_CANDIDATE:'新候选 · 待人工',
  MISSING_LINE_ID:'缺外部行号', AMBIGUOUS_MAPPING:'映射存在歧义', MISSING_MAPPING:'无法映射客户/SKU/单位',
  INVALID_QUANTITY:'数量格式无效', INVALID_SOURCE_AMOUNT:'源行金额格式无效', CUSTOMER_CONFLICT:'整单客户不一致',
  REPEATED_LINE_ID:'同单重复外部行号', UNASSIGNED_ROWS_IN_FILE:'文件存在无法归属订单的行',
};
const errors: Record<string,string> = {
  FILE_SIZE:'文件需为 1–256 KiB。', UTF8:'文件编码不是有效 UTF-8。', CONTROL_CHARACTER:'文件包含不支持的控制字符。',
  CELL_LIMIT:'列数或单元格超限。', ROW_LIMIT:'最多两千数据行。', TRAILING_QUOTE_DATA:'引号后存在错误字符。',
  MISPLACED_QUOTE:'单元格引号位置错误。', UNCLOSED_QUOTE:'引号未闭合。', EMPTY_DATA:'缺少标题或数据行。',
  AMBIGUOUS_HEADER:'列名或字段绑定存在重复。', MISSING_HEADER:'缺少必需列。',
};
const message = (e: unknown) => {
  const code = e instanceof Error ? e.message : '';
  return errors[code] ?? (code.startsWith('WRONG_COLUMN_COUNT: ') ? '列数不符：第 '+code.split(': ')[1]+' 行。' : '预检失败，请检查示例 CSV 或本地加密能力。');
};
function resetFile() {
  generation++; bytes=null; columns.value=[]; mapped.value={...exampleHeaders}; name.value=''; result.value=null; err.value=''; busy.value=false;
}
function clearAll() { resetFile(); known.length=0; accepted.value=false; }
onBeforeUnmount(clearAll);
function assign(data: ArrayBuffer, fileName: string) {
  const row = readExampleCsv(new Uint8Array(data))[0];
  if (!row) throw Error('EMPTY_DATA');
  bytes = data;
  name.value = fileName;
  columns.value = row.cells.map(x => x.trim());
  for (const [key, label] of fields) mapped.value[key] = columns.value.includes(label) ? label : '';
}
function useSample() {
  resetFile();
  try { assign(new TextEncoder().encode(sample).buffer,'[示例]配送预检.csv'); }
  catch(e) { err.value=message(e); }
}
async function choose(e: Event) {
  const input=e.target as HTMLInputElement;
  const file=input.files?.[0]; input.value='';
  if(!file) return;
  resetFile();
  if(!accepted.value || !file.name.toLowerCase().endsWith('.csv') || !file.name.includes('[示例]')) { err.value='仅选择名称含 [示例] 的合成 CSV，不处理真实资料。'; return; }
  if(file.size<1 || file.size>256*1024) { err.value=errors.FILE_SIZE; return; }
  const current=generation; busy.value=true;
  try {
    const data=await file.arrayBuffer();
    if(current===generation && accepted.value) assign(data,file.name);
  } catch(e) { if(current===generation) err.value=message(e); }
  finally { if(current===generation) busy.value=false; }
}
async function inspect() {
  if(!ready.value || !bytes || busy.value) return;
  const current=++generation;
  result.value=null; err.value=''; busy.value=true;
  try {
    const next=await preview(bytes,{ ...mapped.value },known);
    if(current!==generation || !accepted.value) return;
    if(next.orders.some(o=>!o.externalOrder.startsWith('[示例]'))) { err.value='本地候选仅支持 [示例] 开头的外部订单号。'; return; }
    result.value=next;
    for(const o of next.orders) if(o.status==='NEW_CANDIDATE'||o.status==='CHANGED_SOURCE'){
      if(!known.some(k=>k.identity===o.identity&&k.digest===o.digest)) known.push({identity:o.identity,digest:o.digest});
    }
    // Bounded temporary history; evicted entries are no longer detectable. No persistent dedupe promise.
    if(known.length>2000) known.splice(0,known.length-2000);
  } catch(e) { if(current===generation) err.value=message(e); }
  finally { if(current===generation) busy.value=false; }
}
function amount(cents:string|null) {
  if(cents===null) return '未提供';
  const n=cents.padStart(3,'0');
  return n.slice(0,-2)+'.'+n.slice(-2)+' 元';
}
</script>
<template>
  <section class="panel">
    <div class="panel-header"><h2 class="panel-title">04-D 结构化订单导入 <span class="demo-tag">[示例]</span></h2>
      <span class="badge badge-warn">模板映射待校准</span></div>
    <div class="panel-body fields">
      <div class="alert-bar alert-warn">离线预检候选。仅合成示例 CSV；不上传、不保存原件、不扣库存、不记应收。正式报价与审批功能未接入。</div>
      <label><input v-model="accepted" type="checkbox" @change="!accepted && clearAll()" /> 我确认仅使用合成 [示例] 数据</label>
      <div class="filters">
        <button class="btn" :disabled="!accepted || busy" @click="useSample">载入内置 [示例]</button>
        <label>选择本地 [示例] CSV <input type="file" accept=".csv,text/csv" :disabled="!accepted || busy" @change="choose" /></label>
        <button class="btn" :disabled="!accepted" @click="clearAll">清除临时预览及记录</button>
      </div>
      <div v-if="err" class="alert-bar alert-danger" role="alert">{{ err }}</div>
      <template v-if="columns.length">
        <p class="word-break">文件：{{ name }} · 发现 {{ columns.length }} 列</p>
        <div class="table-wrap">
          <table class="data-table"><thead><tr><th>标准字段</th><th>源列映射</th></tr></thead>
            <tbody><tr v-for="[key,label] in fields" :key="key"><td>{{ label }}</td><td>
              <select v-model="mapped[key]" :disabled="busy" @change="result=null">
                <option value="">请选择列</option>
                <option v-for="(column,i) in columns" :key="i" :value="column">{{ column }}</option>
              </select>
            </td></tr></tbody></table>
        </div>
        <div class="filters">
          <button class="btn btn-primary" :disabled="!ready || busy" @click="inspect">{{ busy ? '预检中…' : '开始逐行差异预检' }}</button>
          <button class="btn btn-disabled" disabled title="正式来源与授权尚未接入">确认生成正式草稿（未启用）</button>
        </div>
      </template>
      <template v-if="result">
        <div class="alert-bar alert-info">阶段1：预检不扣库存、不记 AR。重复提示仅限本页暂存的最近 2,000 个候选版本，非正式系统防重。</div>
        <p v-if="result.unassignedRows.length" class="alert-bar alert-danger">无外部单号，文件待人工：第 {{ result.unassignedRows.join('、') }} 行。</p>
        <p class="mono word-break">文件 SHA256：{{ result.fileDigest }}</p>
        <section v-for="order in result.orders" :key="order.identity" class="panel">
          <div class="panel-header"><strong>{{ order.externalOrder }} · {{ labels[order.status] }}</strong><span>源单合计 {{ amount(order.sourceTotalCents) }}</span></div>
          <div v-if="order.issues.length" class="alert-bar alert-danger">{{ order.issues.map(c => labels[c]).join('；') }}</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>源文件行号<br />源单行</th><th>原客户 / 商品 / 单位</th><th>映射客户 / SKU / 单位</th><th>数量 / 源行金额</th><th>标准数量 qty_e3 / 系统金额</th><th>错误理由与防重提示</th></tr></thead>
              <tbody><tr v-for="line in order.lines" :key="line.sourceRow" :class="line.issues.length ? 'row-danger' : order.status==='SEEN_VERSION' ? 'row-quarantine' : ''">
                <td>{{ line.sourceRow }} / {{ line.externalLine || '缺失' }}</td><td>{{ line.customer }} / {{ line.sku }} / {{ line.unit }}</td>
                <td>{{ line.mapping ? [line.mapping.customerId,line.mapping.skuId,line.mapping.unitId].join(' / ') : '待人工匹配' }}</td>
                <td>{{ line.quantity }} / {{ amount(line.sourceCents) }}</td><td>{{ line.qtyE3 ?? '无效' }} / 未报价</td>
                <td>{{ line.issues.length ? line.issues.map(c => labels[c]).join('；') : labels[order.status] }}</td>
              </tr></tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </section>
</template>
