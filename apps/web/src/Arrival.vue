<script setup>
import DispositionWork from "./DispositionWork.vue";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { api, decimal } from "./api.js";
import { pageOptions, scaled } from "./order-entry";
import { scopedCommand, friendly } from "./ScopedCommand";
const props = defineProps({ base: String, identity: Object, targetId: String }),
  emit = defineEmits(["changed", "expired", "close"]);
const busy = ref(false),
  error = ref(""),
  ack = ref(""),
  sources = ref([]),
  sourceId = ref(""),
  source = ref(null),
  detail = ref(null),
  selectedLine = ref(""),
  entries = ref([]),
  observed = ref(false),
  ackChanged = ref(false);
const ab = new AbortController();
let seq = 0;
const mayRecord = computed(() => props.identity.roles.includes("WAREHOUSE")),
  mayReview = computed(() => props.identity.roles.includes("OWNER"));
const reasons = {
  DAMAGED_PACKAGING: "包装破损",
  TEMPERATURE_OR_CONDITION: "温度或品质异常",
  EXPIRED: "过期",
  LABEL_OR_EVIDENCE_MISSING: "标签或证据缺失",
  MANUFACTURER_VARIATION: "实际厂家不符",
  OTHER_REJECTION: "其他拒收原因",
};
function failed(e) {
  if (ab.signal.aborted) return;
  if (e.status === 401) emit("expired");
  else error.value = friendly(e);
}
async function read() {
  error.value = "";
  try {
    if (props.targetId) {
      const d = await api(props.base + "/receipts/" + props.targetId, {
        signal: ab.signal,
      });
      if (!ab.signal.aborted) detail.value = d;
    } else {
      const rows = await pageOptions(
        props.base + "/receipt-sources",
        api,
        ab.signal,
      );
      if (!ab.signal.aborted) sources.value = rows;
    }
  } catch (e) {
    failed(e);
  }
}
async function choose() {
  const n = ++seq;
  entries.value = [];
  detail.value = null;
  source.value = null;
  selectedLine.value = "";
  observed.value = false;
  ack.value = "";
  if (!sourceId.value) return;
  try {
    const s = await api(props.base + "/receipt-sources/" + sourceId.value, {
      signal: ab.signal,
    });
    if (n === seq && !ab.signal.aborted) source.value = s;
  } catch (e) {
    if (n === seq) failed(e);
  }
}
function addLine() {
  const l = source.value?.lines.find(
    (x) => x.sourceLineId === selectedLine.value,
  );
  if (!l || entries.value.length >= 200) return;
  entries.value.push({
    key: crypto.randomUUID(),
    source: l,
    arrived: "",
    rejected: "0",
    reason: "",
    maker: "",
    batch: "",
    production: "",
    end: "",
    boundary: "",
    reportOptions: [],
    makerOptions: [],
    makerMore: false,
    makerCursor: "",
    reportChecked: false,
    inspection: "",
    inspectionVer: "",
    certificate: "",
    certificateVer: "",
  });
}
function actualMaker(x) {
  return x.maker === "MATCH_EXPECTED" ? x.source.expectedManufacturerId : x.maker || null;
}
function resetReport(x) {
  x.reportOptions = []; x.reportChecked = false; x.inspection = ''; x.inspectionVer = ''; x.certificate = ''; x.certificateVer = '';
}
async function reportedMakers(x,more=false) {
  if (busy.value || !source.value) return;
  busy.value=true; error.value='';
  try {
    const r=await api(props.base+'/receipt-sources/'+source.value.poId+'/lines/'+x.source.sourceLineId+'/manufacturer-options?approvedContentVersion='+encodeURIComponent(source.value.approvedContentVersion)+'&limit=50'+(more&&x.makerCursor?'&after='+encodeURIComponent(x.makerCursor):''),{signal:ab.signal});
    if(!Array.isArray(r.items)||!/^\d+$/.test(r.total))throw Error("合法厂家分页不可核验。");
    if (!ab.signal.aborted){x.makerOptions=more?x.makerOptions.concat(r.items):r.items;x.makerCursor=r.items.at(-1)?.manufacturerId||'';x.makerMore=r.items.length===50&&BigInt(x.makerOptions.length)<BigInt(r.total);}
  } catch(e) {failed(e);} finally {if(!ab.signal.aborted)busy.value=false;}
}
async function matchingReports(x) {
  resetReport(x);
  if (busy.value || !source.value || !actualMaker(x) || !x.batch || !x.production) return;
  busy.value=true;error.value='';
  try {
    const qp=new URLSearchParams({approvedContentVersion:source.value.approvedContentVersion,actualManufacturerId:actualMaker(x),batchNo:x.batch,productionDate:x.production});
    const r=await api(props.base+'/receipt-sources/'+source.value.poId+'/lines/'+x.source.sourceLineId+'/report-options?'+qp.toString(),{signal:ab.signal});
    if(!Array.isArray(r.items)||r.items.some(y=>y.reviewState!=='APPROVED'||y.dateState!=='CURRENT_PERIOD'||y.notFoodSafetyApproval!==true||y.physicalIntegrityNotRechecked!==true))throw Error('报告候选口径无法确认。');
    if(!ab.signal.aborted){x.reportOptions=r.items;x.reportChecked=true;}
  }catch(e){failed(e);}finally{if(!ab.signal.aborted)busy.value=false;}
}
function selectedReport(x,kind,event) {
  const r=x.reportOptions.find(v=>v.recordId===event.target.value&&v.type===kind),key=kind==='INSPECTION_REPORT'?'inspection':'certificate';
  x[key]=r?.recordId||'';x[key+'Ver']=r?.version||'';
}
function body() {
  if (!source.value || !entries.value.length || !observed.value)
    throw Error("请选择采购来源、添加实收明细并确认实物来源。");
  const splits = entries.value.map((x) => {
    const a = BigInt(scaled(x.arrived, 3)),
      r = BigInt(scaled(x.rejected, 3, true));
    if (r > a) throw Error("拒收量不得大于实到量。");
    if (r > 0n && !x.reason) throw Error("请填写拒收原因。");
    if (!!x.end !== !!x.boundary)
      throw Error("请同时记录标签截止日和含/不含边界。");
    const reports = [];
    for (const [type, id, v] of [
      ["INSPECTION_REPORT", x.inspection, x.inspectionVer],
      ["CONFORMITY_CERTIFICATE", x.certificate, x.certificateVer],
    ])
      if (id || v) {
        if (
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ||
          !/^\d+$/.test(v) ||
          BigInt(v) < 1n
        )
          throw Error("报告编号与有效版本需成对填写。");
        reports.push({ type, recordId: id, version: v });
      }
    return {
      sourceLineId: x.source.sourceLineId,
      observedSkuId: x.source.skuId,
      baseUnitId: x.source.baseUnitId,
      baseUnitVersion: x.source.baseUnitVersion,
      arrivedBaseQtyE3: String(a),
      immediateRejectedBaseQtyE3: String(r),
      temporaryCustodyBaseQtyE3: String(a - r),
      rejectionReason: r ? x.reason : null,
      actualManufacturerId:
        actualMaker(x),
      batchNo: x.batch || null,
      productionDate: x.production || null,
      endDate: x.end || null,
      endBoundary: x.boundary || null,
      reports,
    };
  });
  return {
    poId: source.value.poId,
    expectedApprovedContentVersion: source.value.approvedContentVersion,
    observedSupplierId: source.value.supplierId,
    splits,
  };
}
async function write(op = "") {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const d = detail.value;
    const path = props.base + "/receipts" + (op ? "/" + d.id + "/" + op : "");
    const values = op
      ? {
          expectedVersion: d.headerVersion,
          ...(op === "approve" && d.recorderEligibilityChanged
            ? { acknowledgeRecorderEligibilityChanged: ackChanged.value }
            : {}),
        }
      : body();
    const r = await scopedCommand(path, props.identity.userId, values);
    if (ab.signal.aborted) return;
    const id = r.id || d?.id;
    if (!id) throw Error("未取得验收单号。");
    ack.value =
      op === "approve"
        ? "已由独立人员确认实际到货；仍非合格库存。"
        : op === "submit"
          ? "已送独立审核。"
          : "已保存到货草稿。";
    emit("changed");
    detail.value = await api(props.base + "/receipts/" + id, {
      signal: ab.signal,
    });
  } catch (e) {
    failed(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
onMounted(read);
onUnmounted(() => ab.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">实际到货登记与审核</h3>
      <button class="btn btn-xs" @click="emit('close')" :disabled="busy">
        关闭
      </button>
    </div>
    <div class="panel-body fields">
      <p>收到多少、拒收多少分别记录；暂收不表示合格、入库、付款或可售。</p>
      <p v-if="error" role="alert" class="alert-bar alert-warn">{{ error }}</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <template v-if="detail"
        ><p class="word-break">
          {{ detail.docNo }} · 状态 {{ detail.status }} · 版本
          {{ detail.headerVersion }}
        </p>
        <div v-for="s in detail.splits" :key="s.splitId" class="panel-body">
          <strong
            >实到 {{ decimal(s.arrivedBaseQtyE3, 3) }}，暂收
            {{ decimal(s.temporaryCustodyBaseQtyE3, 3) }}，拒收
            {{ decimal(s.immediateRejectedBaseQtyE3, 3) }}</strong
          >
          <p>
            批号 {{ s.batchNo || "未核" }} · 生产日期
            {{ s.productionDate || "未核" }} · 报告
            {{ s.reports?.length || 0 }} 份
          </p>
        </div>
        <button
          v-if="
            mayRecord &&
            detail.makerId === identity.userId &&
            detail.status === 'DRAFT'
          "
          class="btn btn-primary"
          :disabled="busy"
          @click="write('submit')"
        >
          确认提交到货验收单</button
        ><template
          v-if="
            mayReview &&
            detail.makerId !== identity.userId &&
            detail.status === 'SUBMITTED'
          "
          ><label v-if="detail.recorderEligibilityChanged"
            ><input
              type="checkbox"
              v-model="ackChanged"
            />已人工复核登记人资格变化</label
          ><button
            class="btn btn-primary"
            :disabled="
              busy || (detail.recorderEligibilityChanged && !ackChanged)
            "
            @click="write('approve')"
          >
            核对实到后独立批准
          </button></template
        ><button
          class="btn btn-xs"
          v-if="targetId"
          @click="read"
          :disabled="busy"
        >
          查最新验收状态</button
        ><DispositionWork
          v-if="detail.status === 'APPROVED' && mayRecord"
          :receipt="detail"
          :base="base"
          :identity="identity"
          @expired="emit('expired')"
      /></template>
      <template v-else-if="mayRecord"
        ><label
          >已批准采购单<select
            class="input"
            v-model="sourceId"
            @change="choose"
            :disabled="busy"
          >
            <option value="">请选择来源</option>
            <option v-for="x in sources" :key="x.id" :value="x.id">
              {{ x.docNo }}
            </option>
          </select></label
        ><template v-if="source"
          ><p>{{ source.supplierName }} · {{ source.warehouseName }}</p>
          <label
            >批准明细<select
              class="input"
              v-model="selectedLine"
              :disabled="busy"
            >
              <option value="">请选择实际商品</option>
              <option
                v-for="l in source.lines"
                :value="l.sourceLineId"
                :key="l.sourceLineId"
              >
                {{ l.skuName }} · 剩余 {{ decimal(l.remainingBaseQtyE3, 3) }}
                {{ l.baseUnitName }}
              </option>
            </select></label
          ><button
            class="btn"
            :disabled="busy || !selectedLine"
            @click="addLine"
          >
            添加一个实际批次
          </button>
          <fieldset v-for="(x, i) in entries" :key="x.key" :disabled="busy">
            <legend>{{ x.source.skuName }} · 批次 {{ i + 1 }}</legend>
            <div class="filters">
              <label
                >实到数量（{{ x.source.baseUnitName }}）<input
                  class="input"
                  v-model.trim="x.arrived"
                  inputmode="decimal" /></label
              ><label
                >现场拒收数量<input
                  class="input"
                  v-model.trim="x.rejected"
                  inputmode="decimal" /></label
              ><label
                >拒收原因<select class="input" v-model="x.reason">
                  <option value="">无拒收</option>
                  <option v-for="(t, k) in reasons" :value="k" :key="k">
                    {{ t }}
                  </option>
                </select></label
              ><label
                >实际厂家核查<select class="input" v-model="x.maker" @change="resetReport(x)">
                  <option value="">未知或待核</option>
                  <option
                    v-if="x.source.expectedManufacturerId"
                    value="MATCH_EXPECTED"
                  >
                    实物为 {{ x.source.expectedManufacturerName }}
                  </option>
                  <option v-for="m in x.makerOptions.filter(m=>m.manufacturerId!==x.source.expectedManufacturerId)" :key="m.manufacturerId" :value="m.manufacturerId">{{m.manufacturerName}}{{m.requiresVariationReview?"（需差异复核）":""}}</option>
                </select></label
              ><button class="btn" type="button" @click="reportedMakers(x)">查本采购来源允许的实际厂家</button><button class="btn" type="button" v-if="x.makerMore" @click="reportedMakers(x,true)">下一批厂家</button><label
                >实物批号<input class="input" v-model.trim="x.batch" @input="resetReport(x)" /></label
              ><label
                >生产日期<input
                  type="date"
                  class="input"
                  v-model="x.production" @input="resetReport(x)" /></label
              ><label
                >标签截止日<input
                  type="date"
                  class="input"
                  v-model="x.end" /></label
              ><label
                >截止边界<select class="input" v-model="x.boundary">
                  <option value="">待核</option>
                  <option value="INCLUSIVE_DATE">含当日</option>
                  <option value="EXCLUSIVE_DATE">不含当日</option>
                </select></label
              ><button class="btn" type="button" :disabled="!actualMaker(x)||!x.batch||!x.production" @click="matchingReports(x)">读取本生产批已审核报告</button>
              <label>检验报告<select class="input" :value="x.inspection" @change="selectedReport(x,'INSPECTION_REPORT',$event)"><option value="">未引用（后续待核）</option><option v-for="r in x.reportOptions.filter(x=>x.type==='INSPECTION_REPORT')" :key="r.recordId" :value="r.recordId">{{r.documentNo}} · v{{r.version}}</option></select></label>
              <label>合格证<select class="input" :value="x.certificate" @change="selectedReport(x,'CONFORMITY_CERTIFICATE',$event)"><option value="">未引用（后续待核）</option><option v-for="r in x.reportOptions.filter(x=>x.type==='CONFORMITY_CERTIFICATE')" :key="r.recordId" :value="r.recordId">{{r.documentNo}} · v{{r.version}}</option></select></label><small v-if="x.reportChecked&&!x.reportOptions.length">当前无已批准且有效的匹配批次报告；仍可记录物理到货，不能因此放行。</small><button class="btn btn-xs" @click="entries.splice(i, 1)">
                移除该批
              </button>
            </div>
          </fieldset>
          <label
            ><input
              type="checkbox"
              v-model="observed"
              :disabled="busy"
            />已核实供应商与商品就是所选来源。无法核实时不按该来源登记，先隔离待核。</label
          ><button
            class="btn btn-primary"
            :disabled="busy || !observed || !entries.length"
            @click="write()"
          >
            保存实际到货草稿
          </button></template
        ></template
      >
    </div>
  </section>
</template>
