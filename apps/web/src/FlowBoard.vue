<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { api, decimal } from "./api.js";
import { scopedCommand, friendly } from "./ScopedCommand";
import {
  flowDefs,
  available,
  flowCommand,
  idOf,
  type Flow,
  type Selection,
  type Preview,
  type Fields,
} from "./flow-controls";
const props = defineProps<{
    allowed: Flow[];
    base: string;
    identity: { userId: string; roles: string[] };
  }>(),
  emit = defineEmits<{ expired: []; changed: [] }>();
const choices = computed(() =>
    props.allowed.filter((k) =>
      flowDefs[k].roles.some((r) => props.identity.roles.includes(r)),
    ),
  ),
  mode = ref<Flow | null>(null),
  rows = ref<Selection[]>([]),
  selected = ref<Selection | null>(null),
  preview = ref<Preview | null>(null),
  busy = ref(false),
  error = ref(""),
  ack = ref(""),
  more = ref(false),
  after = ref("");
let seq = 0;
const ab = new AbortController();
const blank = (): Fields => ({
  qty: "",
  date: "",
  proof: "",
  confirmed: false,
  per: {},
});
const f = ref<Fields>(blank());
async function show(k: Flow, append = false) {
  if (!choices.value.includes(k) || busy.value) return;
  const s = ++seq;
  error.value = "";
  mode.value = k;
  selected.value = null;
  preview.value = null;
  f.value = blank();
  if (!append) {
    rows.value = [];
    after.value = "";
    more.value = false;
  }
  busy.value = true;
  try {
    const d = await api(
      props.base +
        "/" +
        flowDefs[k].path +
        "?limit=25" +
        (append ? "&after=" + encodeURIComponent(after.value) : ""),
      { signal: ab.signal },
    );
    if (ab.signal.aborted || s !== seq) return;
    if (!Array.isArray(d.items) || !/^\d+$/.test(d.total))
      throw Error("业务来源不完整。");
    rows.value = append ? rows.value.concat(d.items) : d.items;
    const last = rows.value.at(-1);
    after.value = last ? idOf(last) : "";
    more.value =
      !!after.value &&
      d.items.length === 25 &&
      BigInt(rows.value.length) < BigInt(d.total);
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
function fail(e: unknown) {
  if (ab.signal.aborted) return;
  if ((e as { status?: number }).status === 401) emit("expired");
  else error.value = friendly(e);
}
async function choose(x: Selection) {
  const k = mode.value;
  if (!k || busy.value) return;
  const s = ++seq;
  busy.value = true;
  error.value = "";
  ack.value = "";
  selected.value = null;
  preview.value = null;
  f.value = blank();
  try {
    const id = idOf(x),
      d = await api(props.base + "/" + flowDefs[k].path + "/" + id, {
        signal: ab.signal,
      });
    const detail = (d.item || d) as Selection;
    if (idOf(detail) !== id) throw Error("来源编号未核对。");
    let pre = null;
    if (
      k === "signature-review" &&
      detail.status === "APPROVED" &&
      props.identity.roles.includes("FINANCE")
    ) {
      const pr = await api(
        props.base + "/signatures/" + id + "/financial-preview",
        { signal: ab.signal },
      );
      pre = pr.item;
    }
    if (s === seq && !ab.signal.aborted) {
      selected.value = detail;
      preview.value = pre;
    }
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
const may = computed(
  () =>
    !!(
      mode.value &&
      selected.value &&
      available(
        mode.value,
        selected.value,
        props.identity.roles,
        props.identity.userId,
        preview.value || undefined,
      )
    ),
);
async function commit() {
  if (!may.value || !mode.value || !selected.value || busy.value) return;
  const k = mode.value;
  error.value = "";
  busy.value = true;
  try {
    const cmd = flowCommand(
      k,
      selected.value,
      f.value,
      preview.value || undefined,
    );
    const r = await scopedCommand(
      props.base + cmd.suffix,
      props.identity.userId,
      cmd.body,
    );
    if (ab.signal.aborted) return;
    const refId =
      r.receiptId || r.signatureId || r.dispatchId || r.id || r.reservationId;
    if (!refId) throw Error("未取得单据回执，请查询最新状态。");
    ack.value =
      "已收到服务器回执：" +
      refId +
      "。只代表本次操作，不代表后续收货、收款或开票。";
    emit("changed");
    busy.value = false;
    await show(k);
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
const labels: Record<string, string> = {
  PENDING: "待审核",
  HELD: "已预占",
  PARTIALLY_DISPATCHED: "部分发运",
  FULLY_DISPATCHED: "全部发运",
  IN_TRANSIT: "在途",
  PARTIALLY_SIGNED: "部分签收",
  FULLY_SIGNED: "已签收",
  APPROVED: "已批准",
  POSTED: "已过账",
  VALID: "有效",
  UNCONFIGURED: "未配置",
  REVIEW_REQUIRED: "需要复核",
  READY_OWNED_QUARANTINE: "已确权隔离",
  READY_OWNED_QUALIFIED: "已确权合格",
  STALE_SOURCE: "来源已变更",
  PARTICIPANT_REVIEW_REQUIRED: "经办人待复核",
  READY_FOR_FINANCE: "待财务确认",
};
const cn = (k?: string) => (k ? labels[k] || k : "—");
onUnmounted(() => {
  seq++;
  ab.abort();
});
</script>
<template>
  <section v-if="choices.length" class="panel accent">
    <div class="panel-header"><h3 class="panel-title">按来源处理</h3></div>
    <div class="panel-body fields">
      <div class="filters">
        <button
          v-for="k in choices"
          :key="k"
          class="btn"
          :disabled="busy"
          @click="
            ack = '';
            show(k);
          "
        >
          {{ flowDefs[k].label }}
        </button>
      </div>
      <p v-if="error" role="alert" class="alert-bar alert-warn">{{ error }}</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <template v-if="mode"
        ><p v-if="busy">正在与服务器核对…</p>
        <p v-if="!busy && !rows.length && !error" class="muted">
          当前范围暂无可查询来源。
        </p>
        <div v-if="rows.length" class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>业务来源</th>
                <th>状态／策略</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rows" :key="idOf(r)">
                <td class="word-break">{{ idOf(r) }}</td>
                <td>{{ cn(r.status || r.target || r.policyState) }}</td>
                <td>
                  <button
                    class="btn btn-xs"
                    :disabled="busy"
                    @click="choose(r)"
                  >
                    核对来源
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <button
          v-if="more"
          class="btn"
          :disabled="busy"
          @click="show(mode, true)"
        >
          加载更多来源
        </button></template
      >
      <template v-if="mode && selected"
        ><h4>{{ flowDefs[mode].label }} · 复核明细</h4>
        <p class="word-break">
          来源 {{ idOf(selected) }} ·
          {{ cn(selected.status || selected.target || selected.policyState) }}
        </p>
        <template v-if="mode === 'post-stock'"
          ><p>
            已批准
            {{ decimal(selected.remainingQtyE3, 3) }} 尚可申请入库，质量桶
            {{
              cn(selected.target)
            }}。实际入库将按来源同时生成成本和应付，不收付款。
          </p></template
        >
        <template v-if="mode === 'hold-source'"
          ><p>
            销售行未占用量 {{ decimal(selected.remainingBaseQtyE3, 3) }} · 政策
            {{
              cn(selected.policyState)
            }}。缺策略或客户约束不满足时停止，绝不强行预占。
          </p></template
        >
        <template v-if="mode === 'post-stock' || mode === 'hold-source'"
          ><label
            >本次数量（基本单位）<input
              class="input"
              v-model.trim="f.qty"
              inputmode="decimal"
              :disabled="busy || !may" /></label
        ></template>
        <p v-if="mode === 'hold-review'">
          本次申请
          {{ decimal(selected.requestedBaseQtyE3, 3) }} 基本单位。确认后按服务端
          FEFO 校验与锁定，不自动发运。
        </p>
        <template
          v-if="mode === 'dispatch-source' || mode === 'signature-source'"
          ><p>
            按对应原库存层／在途行填写实际处理数量；留空不拣出或不签收，不自动取满。
          </p>
          <div
            v-for="r in selected.allocations || []"
            :key="r.position"
            class="filters"
          >
            <span
              >第 {{ r.position }} 层 · 批次 {{ r.lotId }} · 剩余
              {{
                decimal(
                  mode === "dispatch-source"
                    ? r.heldBaseQtyE3
                    : (r.unresolvedBaseQtyE3 ?? r.remainingInTransitBaseQtyE3),
                  3,
                )
              }}</span
            ><label
              >本层实际数量<input
                class="input"
                v-model="
                  f.per[
                    mode === 'dispatch-source'
                      ? String(r.position)
                      : String(r.transitLineId)
                  ]
                "
                inputmode="decimal"
                :disabled="busy || !may"
            /></label></div
        ></template>
        <template v-if="mode === 'signature-source'"
          ><label
            >实际签收日期<input
              class="input"
              type="date"
              v-model="f.date"
              :disabled="busy || !may" /></label
          ><label
            >人工签收凭据号<input
              class="input"
              v-model.trim="f.proof"
              placeholder="POD-MAN-年份-六位流水"
              :disabled="busy || !may" /></label
        ></template>
        <template v-if="mode === 'signature-review'"
          ><p>
            人工凭据 {{ selected.proofReference }} · 实际签收
            {{ selected.actualReceiptDate }} · 实签
            {{ decimal(selected.acceptedBaseQtyE3, 3) }} 基本单位。
          </p>
          <p
            v-for="line in selected.allocations"
            :key="line.transitLineId"
            class="word-break"
          >
            在途行 {{ line.transitLineId }} · 批次 {{ line.lotId }} · 本次实签
            {{ decimal(line.acceptedBaseQtyE3, 3) }}
          </p>
          <div v-if="preview" class="panel">
            <p>
              财务预览：{{ cn(preview.status) }}；含税
              {{ decimal(preview.grossCents, 2) }} 元，净额
              {{ decimal(preview.netCents, 2) }} 元，税
              {{ decimal(preview.taxCents, 2) }} 元，成本
              {{ decimal(preview.costCents, 2) }} 元。
            </p>
          </div></template
        >
        <template v-if="may"
          ><label
            ><input
              type="checkbox"
              v-model="f.confirmed"
              :disabled="busy"
            />已按对应原单、实际凭据、数量及本人岗位复核。仅处理本步骤。</label
          ><button
            class="btn btn-primary"
            :disabled="busy || !f.confirmed"
            @click="commit"
          >
            确认{{ flowDefs[mode].label }}
          </button></template
        >
        <p v-else class="muted">
          该状态、范围或当前岗位不允许处理；不得跳过审批或改写旧单。
        </p></template
      >
    </div>
  </section>
</template>
