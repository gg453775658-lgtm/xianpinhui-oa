<script setup>
import { ref, computed, onUnmounted } from "vue";
import { api, decimal } from "./api.js";
import { scopedCommand, friendly } from "./ScopedCommand";
import { scaled } from "./order-entry";
const props = defineProps({
    base: { type: String, required: true },
    identity: { type: Object, required: true },
    receipt: { type: Object, default: null },
  }),
  emit = defineEmits(["expired"]);
const roles = props.identity.roles,
  uid = props.identity.userId,
  apiBase = props.base + "/receipt-dispositions",
  ab = new AbortController();
const busy = ref(false),
  err = ref(""),
  ack = ref(""),
  rows = ref([]),
  showList = ref(false),
  more = ref(false),
  cursor = ref(""),
  detail = ref(null),
  splits = ref(null),
  f = ref(null),
  checked = ref(false);
const slots = {
  SUPPLIER_BUSINESS_LICENSE: "供应商营业执照",
  MANUFACTURER_BUSINESS_LICENSE: "厂家营业执照",
  MANUFACTURER_SC_LICENSE: "厂家生产许可",
  BATCH_INSPECTION_REPORT: "本批检验报告",
  BATCH_CONFORMITY_CERTIFICATE: "本批合格证",
};
const targets = {
  READY_OWNED_QUARANTINE: "已确权但隔离候选（不准发货）",
  READY_OWNED_QUALIFIED: "确权合格候选（未过账前不准发货）",
  REJECTED: "拒绝接收该暂收量（不等于已退货）",
};
const reasons = {
  QUALITY_FAILED: "质量未达到要求",
  TITLE_NOT_CONFIRMED: "货权未确认",
  SOURCE_OR_POLICY_NOT_ACCEPTABLE: "来源或规则不符合",
  OTHER_REJECTION: "其他拒收",
};
const proofs = {
  PURCHASE_CONTRACT_TITLE_TRANSFER: "采购合同货权转移凭据",
  SIGNED_DELIVERY_ACCEPTANCE: "签字交付验收凭据",
};
const id = (x) =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
const goodVersion = (v) => typeof v === "string" && /^[1-9]\d{0,9}$/.test(v);
function reset() {
  checked.value = false;
  f.value = {
    splitId: "",
    qty: "",
    target: "",
    policy: "",
    evidenceOptions: [],
    optionsFetched: false,
    requiredSlots: [],
    reason: "",
    proofKind: "",
    proof: "",
    attachment: "",
    evidence: Object.fromEntries(
      Object.keys(slots).map((slot) => [slot, { record: "", v: "" }]),
    ),
  };
}
async function run(task) {
  if (busy.value) return;
  busy.value = true;
  err.value = "";
  try {
    await task();
  } catch (e) {
    if (!ab.signal.aborted) {
      if (e.status === 401) emit("expired");
      else err.value = friendly(e);
    }
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
async function begin() {
  await run(async () => {
    if (props.receipt?.status !== "APPROVED" || !roles.includes("WAREHOUSE"))
      return;
    reset();
    detail.value = null;
    splits.value = null;
    const r = await api(apiBase + "/sources/" + props.receipt.id, {
      signal: ab.signal,
    });
    if (!ab.signal.aborted) {
      if (r.receiptId !== props.receipt.id || !Array.isArray(r.splits))
        throw Error("暂收数据无效。");
      splits.value = r.splits;
    }
  });
}
async function list(append = false) {
  await run(async () => {
    reset();
    detail.value = null;
    splits.value = null;
    showList.value = true;
    if (!append) {
      rows.value = [];
      more.value = false;
      cursor.value = "";
    }
    const r = await api(
      apiBase +
        "?limit=25" +
        (append ? "&after=" + encodeURIComponent(cursor.value) : ""),
      { signal: ab.signal },
    );
    if (ab.signal.aborted) return;
    if (
      !Array.isArray(r.items) ||
      !/^\d+$/.test(r.total) ||
      r.items.some((x) => !id(x.id))
    )
      throw Error("处置列表不可核对。");
    rows.value = append ? rows.value.concat(r.items) : r.items;
    cursor.value = r.items.at(-1)?.id || "";
    more.value =
      !!cursor.value &&
      r.items.length === 25 &&
      BigInt(rows.value.length) < BigInt(r.total);
  });
}
async function select(x) {
  await run(async () => {
    if (!rows.value.includes(x)) return;
    reset();
    detail.value = null;
    const r = await api(apiBase + "/" + x.id, { signal: ab.signal });
    if (!ab.signal.aborted && r.id === x.id) detail.value = r;
  });
}
const selected = computed(() =>
    splits.value?.find((s) => s.splitId === f.value?.splitId),
  ),
  finance = computed(
    () =>
      detail.value?.status === "SUBMITTED" &&
      detail.value.target !== "REJECTED" &&
      roles.includes("FINANCE") &&
      !detail.value.financeReviewerId &&
      ![detail.value.makerId, detail.value.qualityReviewerId].includes(uid),
  ),
  owner = computed(
    () =>
      detail.value?.status === "SUBMITTED" &&
      roles.includes("OWNER") &&
      ![
        detail.value.makerId,
        detail.value.qualityReviewerId,
        detail.value.financeReviewerId,
      ].includes(uid),
  );
function resetOptions() {
  if (!f.value) return;
  f.value.policy=""; f.value.evidenceOptions=[];f.value.optionsFetched=false;f.value.requiredSlots=[];
  for(const e of Object.values(f.value.evidence)){e.record="";e.v="";}
  checked.value=false;
}
async function evidenceChoices(){
  resetOptions();
  if(!selected.value)return;
  await run(async()=>{
    const s=selected.value;
    const d=await api(apiBase+"/sources/"+s.receiptId+"/splits/"+s.splitId+"/evidence-options?contentVersion="+encodeURIComponent(s.contentVersion),{signal:ab.signal});
    if(!Array.isArray(d.items)||!Array.isArray(d.requiredSlots)||!goodVersion(d.policyVersion)||d.currentReadinessNotEvaluated!==true||d.items.some(x=>!slots[x.slot]||!id(x.recordId)||!goodVersion(x.version)||x.reviewState!=="APPROVED"||x.dateState!=="CURRENT_PERIOD"||x.notFoodSafetyApproval!==true||x.physicalIntegrityNotRechecked!==true))throw Error("原批次与合规候选无法确认。");
    if(!ab.signal.aborted){f.value.policy=d.policyVersion;f.value.requiredSlots=d.requiredSlots;f.value.evidenceOptions=d.items;f.value.optionsFetched=true;}
  });
}
function chooseEvidence(slot,event){
  const r=f.value.evidenceOptions.find(x=>x.slot===slot&&x.recordId===event.target.value);
  f.value.evidence[slot]={record:r?.recordId||"",v:r?.version||""};checked.value=false;
}
async function commit(op) {
  await run(async () => {
    if (!checked.value || !f.value) return;
    const v = f.value,
      d = detail.value,
      s = selected.value;
    let body,
      suffix = "";
    if (op === "create") {
      if (!s || !roles.includes("WAREHOUSE") || !targets[v.target])
        throw Error("请选择真实批次和处置目标。");
      const q = scaled(v.qty, 3);
      if (
        !/^\d+$/.test(s.remainingTemporaryBaseQtyE3) ||
        BigInt(q) > BigInt(s.remainingTemporaryBaseQtyE3)
      )
        throw Error("超过可处置的暂收量。");
      body = {
        receiptId: s.receiptId,
        contentVersion: s.contentVersion,
        splitId: s.splitId,
        qtyE3: q,
        target: v.target,
      };
      if (v.target === "REJECTED") {
        if (!reasons[v.reason]) throw Error("请选拒收原因。");
        body = { ...body, rejectionReason: v.reason };
      } else {
        if (!goodVersion(v.policy))
          throw Error("请填写实际已获批合规规则版本，不替您假定版本。");
        const evidenceRefs = [];
        for (const [slot, r] of Object.entries(v.evidence)) {
          if (!r.record && !r.v) continue;
          if (!id(r.record) || !goodVersion(r.v))
            throw Error("每项报告须填写真实登记编号及对应版本。");
          evidenceRefs.push({ slot, recordId: r.record, version: r.v });
        }
        body = { ...body, expectedPolicyVersion: v.policy, evidenceRefs };
      }
    } else {
      if (!d || !id(d.id)) return;
      suffix = "/" + d.id + "/" + op;
      body = { expectedVersion: d.version };
      if (op === "finance-review" && finance.value) {
        if (
          !proofs[v.proofKind] ||
          !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v.proof) ||
          !id(v.attachment)
        )
          throw Error("请核实货权凭据类型、编号及实际已登记的附件。");
        Object.assign(body, {
          titleAndCostConfirmed: true,
          proofKind: v.proofKind,
          proofRef: v.proof,
          attachmentId: v.attachment,
        });
      } else if (op === "approve" && owner.value) {
        if (
          d.target !== "REJECTED" &&
          (!d.qualityReviewerId || !d.financeReviewerId)
        )
          throw Error("尚缺独立行政质审或财务确权。");
      } else if (op === "reject" && owner.value) {
        if (!reasons[v.reason]) throw Error("请选择退回原因。");
        body = { ...body, reason: v.reason };
      } else throw Error("阶段或岗位不允许此操作。");
    }
    const r = await scopedCommand(apiBase + suffix, uid, body);
    if (ab.signal.aborted) return;
    if (!id(r.id) || !r.event) throw Error("未取得处置回执。");
    ack.value = "服务器已确认：" + r.id + "。本步骤没有自动入库、付款或发货。";
    checked.value = false;
    detail.value = null;
    splits.value = null;
    showList.value = false;
    rows.value = [];
  });
}
onUnmounted(() => ab.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">暂收批次 · 质审与货权处置</h3>
    </div>
    <div class="panel-body fields">
      <p>
        暂收、确权、库存过账分开。无报告或未满足时效时不承诺可售；原件、库存、付款均不由此页自动处理。
      </p>
      <div class="filters">
        <button
          v-if="receipt?.status === 'APPROVED' && roles.includes('WAREHOUSE')"
          class="btn"
          :disabled="busy"
          @click="begin"
        >
          按此验收单处置暂收批次</button
        ><button v-if="!receipt" class="btn" :disabled="busy" @click="list()">
          本仓确权处置记录
        </button>
      </div>
      <p v-if="err" class="alert-bar alert-warn" role="alert">{{ err }}</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <template v-if="showList"
        ><p v-if="!rows.length && !busy && !err">当前范围没有处置记录。</p>
        <div class="row" v-for="x in rows" :key="x.id">
          {{ x.id }} · {{ targets[x.target] }}
          <button class="btn btn-xs" :disabled="busy" @click="select(x)">
            核对处置明细
          </button>
        </div>
        <button v-if="more" class="btn" :disabled="busy" @click="list(true)">
          更多处置
        </button></template
      >
      <fieldset v-if="f && splits" :disabled="busy">
        <legend>发起处置，不自动过账</legend>
        <label
          >实际暂收批次<select class="input" v-model="f.splitId" @change="resetOptions">
            <option value="">请选择</option>
            <option v-for="s in splits" :key="s.splitId" :value="s.splitId">
              {{ s.lotId || s.splitId }} · 剩余
              {{ decimal(s.remainingTemporaryBaseQtyE3, 3) }}
            </option>
          </select></label
        ><label
          >本次处置数量<input
            class="input"
            inputmode="decimal"
            v-model.trim="f.qty" /></label
        ><label
          >建议处置目标<select class="input" v-model="f.target">
            <option value="">请选择</option>
            <option v-for="(name, k) in targets" :value="k" :key="k">
              {{ name }}
            </option>
          </select></label
        ><template v-if="f.target && f.target !== 'REJECTED'"
          ><button class="btn" :disabled="!selected" @click="evidenceChoices">读取原暂收批合规规则与五项报告</button>
          <p v-if="f.optionsFetched">当前批准规则 v{{f.policy}}；须本人逐项核对引用，未核原件与当前可售资格。</p>
          <div v-for="(name,k) in slots" class="filters" :key="k" v-if="f.optionsFetched">
            <label>{{name}}{{f.requiredSlots.includes(k)?'（当前规则要求）':''}}<select class="input" :value="f.evidence[k].record" @change="chooseEvidence(k,$event)"><option value="">未引用</option><option v-for="r in f.evidenceOptions.filter(x=>x.slot===k)" :key="r.recordId" :value="r.recordId">{{r.documentNo}} · v{{r.version}}</option></select></label>
          </div>
        </template>
      </fieldset>
      <template v-if="detail"
        ><p>
          实际来源 {{ detail.receiptId }} · 批次
          {{ detail.lotId || detail.splitId }} · 数量
          {{ decimal(detail.qtyE3, 3) }} · {{ targets[detail.target] }}
        </p>
        <p>
          现场质量复核
          {{ detail.qualityReviewerId ? "已记录" : "未记录" }}；货权成本
          {{
            detail.titleAndCostConfirmed ? "已记录" : "未记录"
          }}。状态基于原单历史，提交时系统重新校验。
        </p>
        <div v-if="finance" class="filters">
          <label
            >货权凭据类型<select class="input" v-model="f.proofKind">
              <option value="">请选择</option>
              <option v-for="(name, k) in proofs" :key="k" :value="k">
                {{ name }}
              </option>
            </select></label
          ><label
            >内部货权凭据编号<input
              class="input"
              v-model.trim="f.proof" /></label
          ><label
            >采购员实际上传货权凭据后交接的附件编号<input
              class="input"
              v-model.trim="f.attachment"
          /></label></div
      ></template>
      <template v-if="f && (splits || finance || owner)"
        ><label v-if="f.target === 'REJECTED' || owner"
          >拒收／退回原因<select class="input" v-model="f.reason">
            <option value="">请选择</option>
            <option v-for="(name, k) in reasons" :key="k" :value="k">
              {{ name }}
            </option>
          </select></label
        ><label
          ><input
            type="checkbox"
            v-model="checked"
            :disabled="busy"
          />本人已逐项核实选定来源、数量及凭据，不代表放行出库或付款。</label
        ><button
          v-if="splits"
          class="btn btn-primary"
          :disabled="busy || !checked"
          @click="commit('create')"
        >
          提交暂收处置申请</button
        ><button
          v-if="finance"
          class="btn btn-primary"
          :disabled="busy || !checked"
          @click="commit('finance-review')"
        >
          确认货权与成本依据</button
        ><button
          v-if="
            owner &&
            (detail.target === 'REJECTED' ||
              (detail.financeReviewerId && detail.qualityReviewerId))
          "
          class="btn btn-primary"
          :disabled="busy || !checked"
          @click="commit('approve')"
        >
          独立批准本处置</button
        ><button
          v-if="owner"
          class="btn"
          :disabled="busy || !checked || !f.reason"
          @click="commit('reject')"
        >
          退回本处置
        </button></template
      >
    </div>
  </section>
</template>
