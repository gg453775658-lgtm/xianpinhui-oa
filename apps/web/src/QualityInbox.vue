<script setup>
import { ref, onMounted, onUnmounted } from "vue";
import { api, decimal } from "./api.js";
import { scopedCommand, friendly } from "./ScopedCommand";
const props = defineProps({ identity: { type: Object, required: true } }),
  emit = defineEmits(["expired"]);
const tasks = ref([]),
  active = ref(null),
  detail = ref(null),
  ack = ref(""),
  checked = ref(false),
  busy = ref(false),
  error = ref(""),
  more = ref(false),
  after = ref("");
const ab = new AbortController();
const labels = {
  READY_OWNED_QUARANTINE: "已确权隔离候选",
  READY_OWNED_QUALIFIED: "合格入库候选",
  REJECTED: "拒收候选",
};
const valid = (x) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
function fail(e) {
  if (ab.signal.aborted) return;
  if (e.status === 401) emit("expired");
  else
    error.value =
      e.status === 404 || e.status === 403
        ? "本环境尚未接入本人质审待办，或当前岗位无权访问。不会列举仓库或猜测单号。"
        : friendly(e);
}
async function list(append = false) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  active.value = null;
  detail.value = null;
  checked.value = false;
  if (!append) {
    tasks.value = [];
    more.value = false;
    after.value = "";
  }
  try {
    const d = await api(
      "/api/v1/core/my/receipt-quality-tasks?limit=25" +
        (append ? "&after=" + encodeURIComponent(after.value) : ""),
      { signal: ab.signal },
    );
    if (ab.signal.aborted) return;
    if (
      !Array.isArray(d.items) ||
      !/^\d+$/.test(d.total) ||
      !d.items.every(
        (t) =>
          valid(t.projectId) &&
          valid(t.warehouseId) &&
          valid(t.dispositionId) &&
          String(t.version).match(/^[1-9]\d*$/) &&
          t.taskKind === "RECEIPT_QUALITY_REVIEW" &&
          t.status === "PENDING_REVIEW",
      )
    )
      throw Error("收到的待办范围不完整，已停止。");
    tasks.value = append ? tasks.value.concat(d.items) : d.items;
    after.value = d.items.at(-1)?.dispositionId || "";
    more.value =
      !!after.value &&
      d.items.length === 25 &&
      BigInt(tasks.value.length) < BigInt(d.total);
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
const path = (t) =>
  "/api/v1/core/projects/" +
  t.projectId +
  "/warehouses/" +
  t.warehouseId +
  "/receipt-dispositions/" +
  t.dispositionId;
async function open(t) {
  if (busy.value || !tasks.value.includes(t)) return;
  checked.value = false;
  error.value = "";
  detail.value = null;
  active.value = null;
  busy.value = true;
  try {
    const d = await api(path(t), { signal: ab.signal });
    if (ab.signal.aborted) return;
    if (
      d.id !== t.dispositionId ||
      d.projectId !== t.projectId ||
      d.warehouseId !== t.warehouseId ||
      String(d.version) !== String(t.version) ||
      d.qualityReviewerId ||
      d.makerId === props.identity.userId
    )
      throw Error("记录已变化或不允许同人审核，请刷新待办。");
    active.value = t;
    detail.value = d;
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
async function review() {
  if (busy.value || !checked.value || !active.value || !detail.value) return;
  busy.value = true;
  error.value = "";
  try {
    const t = active.value;
    const d = await scopedCommand(
      path(t) + "/quality-review",
      props.identity.userId,
      {
        expectedVersion: String(t.version),
        physicalCheck: "CHECKED_NO_BLOCKING_PHYSICAL_DEFECT",
      },
    );
    if (ab.signal.aborted) return;
    if (d.id !== t.dispositionId || d.event !== "QUALITY_REVIEWED")
      throw Error("未取得本任务的质审回执。");
    ack.value = "已记录现场质量复核，不等于已入库、可发货或已付款。";
    busy.value = false;
    await list();
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
onMounted(list);
onUnmounted(() => ab.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">本人待质审 · 核心 OA</h3>
      <button class="btn btn-xs" :disabled="busy" @click="list()">
        刷新待办
      </button>
    </div>
    <div class="panel-body fields">
      <p v-if="error" class="alert-bar alert-warn" role="alert">{{ error }}</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <p v-if="!tasks.length && !busy && !error">
        当前没有分配给本岗位的待审收货处置。
      </p>
      <div v-for="t in tasks" :key="t.dispositionId" class="filters">
        <span class="word-break"
          >{{ t.dispositionId }} · {{ labels[t.target] || t.target }} ·
          候选，未确认可入库</span
        ><button class="btn btn-xs" :disabled="busy" @click="open(t)">
          核对这项待办
        </button>
      </div>
      <button v-if="more" class="btn" @click="list(true)" :disabled="busy">
        更多待办
      </button>
      <template v-if="detail"
        ><p>
          批次 {{ detail.lotId || "待核" }} · 数量
          {{ decimal(detail.qtyE3, 3) }} · 当前版本 {{ detail.version }}
        </p>
        <label
          ><input
            type="checkbox"
            v-model="checked"
            :disabled="busy"
          />本人已核对现场实物与可用证据，未发现阻断性实物缺陷。未核不勾选。</label
        ><button
          class="btn btn-primary"
          :disabled="busy || !checked"
          @click="review"
        >
          确认个人质审
        </button></template
      >
    </div>
  </section>
</template>
