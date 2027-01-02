<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { api, decimal, messageFor } from "./api.js";

const props = defineProps<{ base: string }>();
const emit = defineEmits<{ expired: [] }>();
const PAGE = 25;
const sourceTypes = {
  IN_RETURN_QUARANTINE: "拒收后返仓",
  IN_SIGNED_RETURN_QUARANTINE: "已签收后实物退回",
} as const;
type Layer = {
  id: string; lot: string; unit: string; sku: string; source: string;
  request: string; date: string; quantity: string;
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function readLayer(row: Record<string, unknown>): Layer {
  const { id, lotId, baseUnitId, skuId, returnRequestId, actualReturnDate, movementKind, returnedBaseQtyE3 } = row;
  if (row.returnedLayerId !== id || row.bucket !== "QUARANTINE" ||
    row.qualityState !== "QUARANTINE_RETURNED_INELIGIBLE" || row.isSellable !== false ||
    typeof movementKind !== "string" || !Object.hasOwn(sourceTypes, movementKind) ||
    typeof returnedBaseQtyE3 !== "string" || !/^[1-9]\d*$/.test(returnedBaseQtyE3) ||
    typeof actualReturnDate !== "string" || !/^\d{4}-\d\d-\d\d$/.test(actualReturnDate) ||
    ![id, lotId, baseUnitId, skuId, returnRequestId].every(v => typeof v === "string" && uuid.test(v)))
    throw Error("返仓隔离记录格式未确认。");
  return {id: String(id), lot: String(lotId), unit: String(baseUnitId), sku: String(skuId),
    source: sourceTypes[movementKind as keyof typeof sourceTypes], request: String(returnRequestId),
    date: actualReturnDate, quantity: decimal(returnedBaseQtyE3, 3)};
}
const rows = ref<Layer[]>([]), started = ref(false), more = ref(false), busy = ref(false), error = ref("");
const controller = new AbortController();
async function load(append = false) {
  if (busy.value || (append && !more.value)) return;
  const cursor = append ? rows.value.at(-1)?.id : "";
  started.value = true; busy.value = true; error.value = "";
  if (!append) { rows.value = []; more.value = false; }
  try {
    const page = await api(props.base + "/return-quarantine-layers?limit=" + PAGE +
      (cursor ? "&after=" + encodeURIComponent(cursor) : ""), {signal: controller.signal});
    if (controller.signal.aborted) return;
    if (!Array.isArray(page?.items) || page.items.length > PAGE ||
        typeof page.total !== "string" || !/^\d+$/.test(page.total)) throw Error("分页格式未确认。");
    const incoming = page.items.map(readLayer) as Layer[];
    let last = cursor ?? "";
    for (const row of incoming) {
      if (row.id <= last) throw Error("分页顺序未确认。");
      last = row.id;
    }
    rows.value = append ? [...rows.value, ...incoming] : incoming;
    more.value = incoming.length === PAGE && BigInt(rows.value.length) < BigInt(page.total);
  } catch (e) {
    if (controller.signal.aborted) return;
    rows.value = []; more.value = false;
    const status = (e as {status?: number})?.status;
    if (status === 401) emit("expired");
    else error.value = status === undefined ? "隔离层数据未能核实，请重新查询。" : messageFor(e);
  } finally { if (!controller.signal.aborted) busy.value = false; }
}
onBeforeUnmount(() => controller.abort());
</script>
<template>
  <section aria-label="已过账返仓隔离层">
    <h4>已过账返仓隔离层</h4>
    <p class="muted">只列当前项目、仓库已实际退回的批次，不含未返仓单。这里不办理复检、放行或再次入库。</p>
    <button class="btn" :disabled="busy" @click="load()">{{ started ? "刷新隔离层" : "查看隔离层" }}</button>
    <p v-if="busy" role="status">正在读取隔离层…</p>
    <p v-if="error" class="alert-bar alert-warn" role="alert">{{error}}</p>
    <p v-else-if="started && !busy && !rows.length">当前范围没有已过账返仓隔离层。</p>
    <div v-if="rows.length" class="table-wrap"><table class="data-table">
      <thead><tr><th>退回来源／单号</th><th>批次／商品编号</th><th>退回数量／基础单位编号</th><th>实际返仓日期</th><th>库存状态</th></tr></thead>
      <tbody><tr v-for="row in rows" :key="row.id">
        <td>{{row.source}}<br>{{row.request}}</td><td>{{row.lot}}<br>{{row.sku}}</td>
        <td>{{row.quantity}}<br>{{row.unit}}</td><td>{{row.date}}</td><td>隔离，不可售</td>
      </tr></tbody>
    </table></div>
    <button v-if="more" class="btn" :disabled="busy" @click="load(true)">更多隔离层</button>
  </section>
</template>
