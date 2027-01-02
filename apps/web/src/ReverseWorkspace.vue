<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import ReturnedLayers from "./ReturnedLayers.vue";
import { api, decimal } from "./api.js";
import { scopedCommand, friendly } from "./ScopedCommand";
import {
  commands,
  isMoney,
  isSource,
  kinds,
  reasonLabels,
  reverseCommand,
  tabs,
  type Rev,
  type RevInput,
  type Tab,
} from "./reverse-controls";
const props = defineProps<{
    section: "reject" | "signed";
    base: string;
    identity: { roles: string[]; userId: string };
  }>(),
  emit = defineEmits<{ expired: [] }>();
const board = ref<HTMLDialogElement | null>(null),
  pick = ref<Rev | null>(null),
  list = ref<Rev[]>([]),
  err = ref(""),
  ack = ref(""),
  busy = ref(false),
  more = ref(false),
  after = ref(""),
  selected = ref<Tab | null>(null),
  ab = new AbortController();
const tabsHere = computed<Tab[]>(() =>
  props.section === "reject"
    ? [
        "refusals",
        "refusal-sources",
        "rejected-return-sources",
        "rejected-returns",
      ]
    : ["signed-returns", "signed-return-sources"],
);
const roles = props.identity.roles,
  financial = isMoney(roles),
  readMoney = (v?: string) =>
    v === undefined ? "无可见已核金额" : decimal(v, 2) + " 元";
const clean = (): RevInput => ({
    kind: "",
    date: "",
    proof: "",
    checked: false,
    rows: {},
  }),
  f = ref<RevInput>(clean());
const action = computed(() =>
  pick.value && selected.value
    ? commands(selected.value, pick.value, roles, f.value.kind)
    : [],
);
const human: Record<string, string> = {
  PENDING: "待独立复核",
  CONFIRMED: "拒收已确认",
  APPROVED: "已审核，待独立过账",
  POSTED: "已过账",
  REJECTED: "已退回",
  VOIDED: "已作废",
  CANCELLED: "已撤销",
  REJECTED_PENDING_RETURN: "已拒收，待实物返仓",
  PARTIALLY_RETURNED: "部分返仓",
  ALL_REJECTED_RETURNED: "已全部返仓",
  NONE: "无已确认拒收",
  QUARANTINE_RETURNED_INELIGIBLE: "返仓隔离 · 不可售",
  PARTICIPANT_REVIEW_REQUIRED: "经办人资格待核",
  QUANTITY_OR_PROOF_REVIEW_REQUIRED: "数量或凭据待核",
  STALE_SOURCE: "原单已变化",
  PENDING_REVIEW: "待独立复核",
  PENDING_POST: "待独立过账",
  READY_FOR_REVIEW: "可复核候选",
  READY_FOR_WAREHOUSE_POST: "待仓库独立过账",
};
const cn = (v?: string) => (v ? human[v] || v : "—");
async function work(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  err.value = "";
  try {
    await fn();
  } catch (e) {
    if (!ab.signal.aborted) {
      if ((e as { status?: number }).status === 401) emit("expired");
      else if ((e as { status?: number }).status === 404)
        err.value =
          "本环境未接入该能力，或此岗位无权访问此范围。未提交任何新操作。";
      else err.value = friendly(e);
    }
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
async function fetchList(t: Tab, append = false) {
  if (!tabsHere.value.includes(t)) return;
  await work(async () => {
    selected.value = t;
    if (!append) {
      list.value = [];
      after.value = "";
      more.value = false;
    }
    const r = await api(
      props.base +
        "/" +
        t +
        "?limit=25" +
        (append ? "&after=" + encodeURIComponent(after.value) : ""),
      { signal: ab.signal },
    );
    if (ab.signal.aborted) return;
    if (!Array.isArray(r.items) || !/^\d+$/.test(r.total))
      throw Error("来源分页不完整，停止展示。");
    list.value = append ? list.value.concat(r.items) : r.items;
    after.value = r.items.at(-1)?.id || "";
    more.value =
      !!after.value &&
      r.items.length === 25 &&
      BigInt(list.value.length) < BigInt(r.total);
  });
}
async function open(r: Rev) {
  if (!selected.value) return;
  await work(async () => {
    const t = selected.value,
      d = (await api(props.base + "/" + t + "/" + r.id, { signal: ab.signal }))
        .item;
    if (ab.signal.aborted) return;
    if (d?.id !== r.id) throw Error("单据来源尚未核实。");
    pick.value = d;
    f.value = clean();
    f.value.rows = Object.fromEntries(
      (d.allocations || []).map((x) => [
        x.transitLineId,
        { qty: "", reason: "" },
      ]),
    );
    board.value?.showModal();
  });
}
function close() {
  if (!busy.value) {
    board.value?.close();
    pick.value = null;
    err.value = "";
  }
}
function changeKind() {
  f.value.checked = false;
  for (const row of Object.values(f.value.rows)) row.qty = "";
}
function buttonLabel(op: string) {
  if (op === "confirm") return "独立确认拒收";
  if (op === "approve")
    return props.section === "signed" ? "独立复核红冲" : "独立验收返仓";
  if (op === "post")
    return props.section === "signed" ? "执行红冲（仅账务）" : "独立隔离过账";
  return selected.value === "refusal-sources"
    ? "登记拒收"
    : selected.value === "rejected-return-sources"
      ? "确认实际返仓"
      : "提交退货／更正申请";
}
async function submit(op: string) {
  if (!selected.value || !pick.value) return;
  const t = selected.value,
    d = pick.value;
  await work(async () => {
    const cmd = reverseCommand(t, op, d, f.value, roles);
    const r = await scopedCommand(
      props.base + cmd.path,
      props.identity.userId,
      cmd.body,
    );
    if (ab.signal.aborted) return;
    if (!r.id || !r.requestId) throw Error("未核对回执，不另发请求。");
    ack.value =
      buttonLabel(op) +
      "已收到服务器回执：" +
      r.id +
      "。不等同于真实退款、实物放行或自动复检。";
    board.value?.close();
    pick.value = null;
    f.value = clean();
    busy.value = false;
    await fetchList(t);
  });
}
onMounted(() =>
  fetchList(props.section === "signed" ? "signed-returns" : "refusals"),
);
onUnmounted(() => ab.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">
        {{ section === "reject" ? "拒收与实际返仓隔离" : "已签退货红冲" }}
      </h3>
      <span class="badge badge-info">字段初版 · 待视觉对稿</span>
    </div>
    <div class="panel-body fields">
      <p>
        {{
          section === "reject"
            ? "拒收不等于实物返仓。登记、独立验收、隔离过账分开；复检或隔离放行尚无此页可执行流程。"
            : "实物退回与仅价值更正分开；财务红冲是管理账，不会发起退款或税控操作。"
        }}
      </p>
      <p v-if="section === 'reject'" class="muted">
        超时返仓须按已核准期限判定，当前接口未提供期限，不凭天数报超时。
      </p>
      <ReturnedLayers
        v-if="section === 'reject' && roles.some(r => ['OWNER','FINANCE','WAREHOUSE'].includes(r))"
        :key="base"
        :base="base"
        @expired="emit('expired')"
      />
      <div class="filters">
        <button
          class="btn"
          v-for="t in tabsHere"
          :key="t"
          :disabled="busy"
          @click="fetchList(t)"
        >
          {{ tabs[t] }}
        </button>
      </div>
      <p role="alert" v-if="err && !pick" class="alert-bar alert-warn">
        {{ err }}
      </p>
      <p role="status" v-if="ack">{{ ack }}</p>
      <p v-if="selected && !list.length && !busy && !err">
        当前范围没有此类记录。
      </p>
      <div v-if="list.length" class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>单号／来源</th>
              <th>原销售或签收单</th>
              <th>客户（授权编号）</th>
              <th>
                {{ section === "reject" ? "拒收或返仓数量" : "退货金额" }}
              </th>
              <th>状态</th>
              <th>明细</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in list" :key="r.id">
              <td class="word-break">{{ r.id }}</td>
              <td class="word-break">
                {{ r.saleId || r.signatureId || "未返回" }}
              </td>
              <td class="word-break">{{ r.customerId || "未返回" }}</td>
              <td>
                {{
                  section === "reject"
                    ? decimal(
                        r.refusedBaseQtyE3 ||
                          r.receivedBaseQtyE3 ||
                          r.unresolvedBaseQtyE3,
                        3,
                      )
                    : financial
                      ? readMoney(r.grossCents)
                      : "当前岗位不显示"
                }}
              </td>
              <td>{{ cn(r.status || r.returnStatus) }}</td>
              <td>
                <button class="btn btn-xs" :disabled="busy" @click="open(r)">
                  查看原单与操作
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <button
        v-if="more && selected"
        class="btn"
        @click="fetchList(selected, true)"
        :disabled="busy"
      >
        下一批
      </button>
    </div>
  </section>
  <dialog
    ref="board"
    @cancel.prevent="close"
    @close="pick = null"
    class="oa-operation-dialog"
  >
    <article v-if="pick && selected" class="panel">
      <div class="panel-header">
        <h3>{{ tabs[selected] }} · 逐项核对</h3>
        <button class="btn" :disabled="busy" @click="close">关闭</button>
      </div>
      <div class="panel-body fields">
        <p class="word-break">
          原始单据 {{ pick.id }} · 原销售／签收
          {{ pick.saleId || pick.signatureId || "未返回" }} ·
          {{ cn(pick.status || pick.returnStatus) }}
        </p>
        <p v-if="pick.proofReference || pick.returnProofReference">
          原人工凭据
          {{ pick.proofReference || pick.returnProofReference }}；日期
          {{
            pick.actualDate || pick.actualRefusalDate || pick.actualReturnDate
          }}
        </p>
        <p v-if="pick.qualityState || pick.returnStatus">
          {{ cn(pick.returnStatus) }} {{ cn(pick.qualityState) }}
          {{ pick.isSellable === false ? "不可销售，不进入 FEFO" : "" }}
        </p>
        <p v-if="pick.workflowState">{{ cn(pick.workflowState) }}</p>
        <p v-if="pick.postingId" class="word-break">
          管理账凭证 {{ pick.postingId }}
        </p>
        <p v-if="financial">
          原层成本调整 {{ readMoney(pick.costCents) }}；应收反向含税额
          {{ readMoney(pick.grossCents) }}（税
          {{ readMoney(pick.taxCents) }}，未税
          {{ readMoney(pick.netCents) }}）。不由前端补算。
        </p>
        <template v-if="selected === 'signed-return-sources'"
          ><label
            >业务类型<select
              class="input"
              v-model="f.kind"
              :disabled="busy"
              @change="changeKind"
            >
              <option value="">请明确选择</option>
              <option
                v-if="roles.includes('WAREHOUSE')"
                value="PHYSICAL_RETURN"
              >
                {{ kinds.PHYSICAL_RETURN }}
              </option>
              <option v-if="roles.includes('FINANCE')" value="VALUE_CORRECTION">
                {{ kinds.VALUE_CORRECTION }}
              </option>
            </select></label
          >
          <p v-if="f.kind === 'VALUE_CORRECTION'" class="alert-bar alert-warn">
            这不是可任填金额的退款。系统按原签收与现有调整重算；不收实物、不冲回实物成本。存在下游锁时不能绕过。
          </p></template
        >
        <div
          class="panel-body"
          v-for="l in pick.allocations"
          :key="l.transitLineId"
        >
          <p class="word-break">
            原在途行 {{ l.transitLineId }} · 实物批次 {{ l.lotId }} ·
            原层可处理／历史实收
            {{
              decimal(
                l.unresolvedBaseQtyE3 ||
                  l.remainingReturnBaseQtyE3 ||
                  l.receivedBaseQtyE3 ||
                  l.returnedBaseQtyE3 ||
                  l.refusedBaseQtyE3,
                3,
              )
            }}
          </p>
          <template
            v-if="
              isSource(selected) &&
              action.includes('request') &&
              f.kind !== 'VALUE_CORRECTION'
            "
            ><label
              >本层实际数量<input
                class="input"
                inputmode="decimal"
                v-model.trim="f.rows[l.transitLineId].qty"
                :disabled="busy"
                @input="f.checked = false" /></label
            ><label v-if="selected === 'refusal-sources'"
              >本层拒收原因<select
                class="input"
                v-model="f.rows[l.transitLineId].reason"
                :disabled="busy"
                @change="f.checked = false"
              >
                <option value="">请选择</option>
                <option v-for="(lbl, k) in reasonLabels" :key="k" :value="k">
                  {{ lbl }}
                </option>
              </select></label
            ></template
          >
        </div>
        <template v-if="action.includes('request')"
          ><label
            >实际业务日期<input
              class="input"
              type="date"
              v-model="f.date"
              :disabled="busy"
              @input="f.checked = false" /></label
          ><label
            >实际人工凭据编号<input
              class="input"
              v-model.trim="f.proof"
              placeholder="按业务填写 POD/RTR/SRET/COR-MAN-年份-六位流水"
              :disabled="busy"
              @input="f.checked = false" /></label
        ></template>
        <p v-if="err" role="alert" class="alert-bar alert-warn">{{ err }}</p>
        <template v-if="action.length"
          ><label
            ><input
              type="checkbox"
              v-model="f.checked"
              :disabled="busy"
            />已核实此原单、实际凭据、数量与本人职责；超原量、重复红冲或下游未解除不得再发。</label
          ><button
            class="btn btn-primary"
            v-for="op in action"
            :key="op"
            :disabled="!f.checked || busy"
            @click="submit(op)"
          >
            {{ buttonLabel(op) }}
          </button></template
        >
        <p v-else class="muted">
          当前没有可执行的已授权操作；隔离待检不能直接放行。
        </p>
      </div>
    </article>
  </dialog>
</template>
<style scoped>
.oa-operation-dialog {
  width: min(760px, 92vw);
  max-height: 84vh;
  overflow: auto;
  border: 0;
  border-radius: 12px;
  padding: 0;
  color: inherit;
}
.oa-operation-dialog::backdrop {
  background: rgb(15 36 55 / 0.52);
}
</style>
