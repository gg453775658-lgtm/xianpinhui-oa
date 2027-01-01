<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from "vue";
import { api, decimal } from "./api.js";
import { scopedCommand, friendly } from "./ScopedCommand";
import { scaled } from "./order-entry";
import {
  amountTriplet,
  deskNames,
  money,
  paged,
  scopes,
  validId,
  type FinanceKind,
  type FinanceRef,
} from "./finance-source";
const props = defineProps<{
    pid: string;
    identity: { userId: string; roles: string[] };
  }>(),
  emit = defineEmits<{ expired: [] }>();
const scope = scopes(props.pid),
  ab = new AbortController(),
  roles = props.identity.roles,
  uid = props.identity.userId;
const allowed = roles.some((r) => r === "OWNER" || r === "FINANCE");
const kind = ref<FinanceKind | null>(null),
  list = ref<FinanceRef[]>([]),
  active = ref<FinanceRef | null>(null),
  confirmed = ref(false),
  creating = ref(false),
  available = ref(false),
  cursor = ref(""),
  err = ref(""),
  ack = ref(""),
  busy = ref(false);
const counterparties = ref<FinanceRef[]>([]), counterpartyLoaded=ref(false),
  parts = ref<FinanceRef[]>([]),
  tickets = ref<FinanceRef[]>([]),
  sources = ref<FinanceRef[]>([]),
  sourcePreview = ref<FinanceRef | null>(null),
  more = reactive(new Map<string, string>());
const empty = () => ({
  direction: "RECEIPT",
  pid: props.pid,
  party: "",
  date: "",
  proof: "",
  gross: "",
  net: "",
  tax: "",
  rate: "",
  part: "",
  item: "",
  ticket: "",
  number: "",
  code: "",
  paperType: "",
  checked: false,
});
const f = ref(empty());
const src = computed(() => sources.value.find((x) => x.id === f.value.item)),
  part = computed(() => parts.value.find((x) => x.id === f.value.part)),
  paper = computed(() => tickets.value.find((x) => x.id === f.value.ticket)),
  inbound = computed(() => f.value.direction === "RECEIPT");
const registering = computed(() => kind.value==="cash" || kind.value==="invoice");
const people = computed(() => registering.value
  ? counterparties.value.map(p=>({id:p.id,label:[p.name,p.code].filter(Boolean).join(" · ")}))
  : Array.from(new Set(sources.value.map(r=>(inbound.value?r.customerId:r.supplierId)||"").filter(Boolean))).map(id=>({id,label:id})));
const hold = (op: string) => {
  const a = active.value;
  if (!a || !kind.value) return false;
  // Match records deliberately do not expose user identities: require the current server's explicit candidate flag.
  if (
    kind.value === "match" &&
    (op === "approve" ? a.reviewCandidate : a.postCandidate) !== true
  )
    return false;

  if (op === "approve")
    return (
      roles.includes("OWNER") &&
      ["REQUESTED", "PENDING_REVIEW"].includes(a.status || "") &&
      a.reviewCandidate !== false &&
      a.makerId !== uid
    );
  if (op === "post")
    return (
      roles.includes("FINANCE") &&
      a.status === "APPROVED" &&
      a.postCandidate !== false &&
      a.makerId !== uid &&
      a.reviewerId !== uid
    );
  return false;
};
function fail(e: unknown) {
  if (ab.signal.aborted) return;
  if ((e as { status?: number }).status === 401) emit("expired");
  else if ((e as { status?: number }).status === 404)
    err.value =
      "本环境尚未接入此能力，或当前岗位无权访问；不会使用演示数替代。";
  else err.value = friendly(e);
}
async function work(fn: () => Promise<void>) {
  if (!allowed || busy.value) return;
  busy.value = true;
  err.value = "";
  try {
    await fn();
  } catch (e) {
    fail(e);
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
async function select(k: FinanceKind, append = false) {
  await work(async () => {
    kind.value = k;
    active.value = null;
    creating.value = false;
    confirmed.value = false;
    if (!append) {
      available.value = false;
      list.value = [];
      cursor.value = "";
    }
    const x = await paged(
      scope[k],
      { signal: ab.signal },
      api,
      append ? cursor.value : "",
    );
    if (ab.signal.aborted) return;
    available.value = true;
    list.value = append ? list.value.concat(x.items) : x.items;
    cursor.value = x.next;
  });
}
async function open(r: FinanceRef) {
  if (!kind.value || !list.value.includes(r)) return;
  await work(async () => {
    const x = await api(scope[kind.value!] + "/" + r.id, { signal: ab.signal });
    if (ab.signal.aborted) return;
    const raw = x.item || x;
    if (raw.id !== r.id && !Array.isArray(raw.items))
      throw Error("未能匹配单据编号。");
    if (raw.id !== r.id) throw Error("未能打开指定单据。");
    active.value = { ...r, ...raw };
    confirmed.value = false;
    creating.value = false;
  });
}
async function loadSets(append?: "source" | "part" | "ticket" | "counterparty") {
  const s = scope;
  const needs =
    kind.value === "allocation"
      ? ["source", "part"]
      : kind.value === "match"
        ? ["source", "ticket"]
        : ["counterparty"];
  if (!append) {
    more.clear();
    counterparties.value=[];counterpartyLoaded.value=false;
    sources.value = [];
    parts.value = [];
    tickets.value = [];
    f.value.item = "";
    f.value.party = "";
    f.value.part = "";
    f.value.ticket = "";
    sourcePreview.value = null;
  }
  const currentKind=kind.value, currentDir=f.value.direction;
  if(registering.value){
    if(append && append!=="counterparty")return;
    const purpose=currentKind==="cash"?"CASH_REGISTRATION":"INVOICE_REGISTRATION",partyKind=currentDir==="RECEIPT"?"CUSTOMER":"SUPPLIER";
    const query=new URLSearchParams({purpose,partyKind,limit:"25"});
    const after=append?more.get("counterparty"):"";
    if(after)query.set("after",after);
    const d=await api("/api/v1/core/projects/"+props.pid+"/finance-counterparties?"+query.toString(),{signal:ab.signal});
    if(ab.signal.aborted||kind.value!==currentKind||f.value.direction!==currentDir)return;
    if(!d.requestId||!Array.isArray(d.items)||d.items.some((p:FinanceRef)=>!validId(p.id)||p.status!=="ACTIVE"||typeof p.name!=="string"||typeof p.code!=="string")||!(d.nextAfter===null||validId(d.nextAfter)))throw Error("未取得真实有效往来主档。");
    counterparties.value=append?counterparties.value.concat(d.items):d.items;
    counterpartyLoaded.value=true;
    more.set("counterparty",d.nextAfter||"");return;
  }
  const responses = await Promise.all(
    needs
      .filter((x) => !append || append === x)
      .map(
        async (n) =>
          [
            n,
            await paged(
              n === "part"
                ? s.parts
                : n === "ticket"
                  ? s.tickets
                  : inbound.value
                    ? s.ar
                    : s.ap,
              { signal: ab.signal },
              api,
              append ? more.get(n) : "",
            ),
          ] as const,
      ),
  );
  if (ab.signal.aborted) return;
  for (const [n, r] of responses) {
    const dest = n === "part" ? parts : n === "ticket" ? tickets : sources;
    dest.value = append ? dest.value.concat(r.items) : r.items;
    more.set(n, r.next);
  }
}
async function create() {
  if (!available.value || !roles.includes("FINANCE")) return;
  await work(async () => {
    active.value = null;
    creating.value = true;
    f.value = empty();
    confirmed.value = false;
    await loadSets();
  });
}
function changeDir() {
  confirmed.value = false;
  work(() => loadSets());
}
async function preview() {
  confirmed.value = false;
  sourcePreview.value = null;
  if (kind.value !== "match" || !src.value) return;
  await work(async () => {
    const v = await api(
      scope.sources + "/" + (inbound.value ? "AR" : "AP") + "/" + src.value!.id,
      { signal: ab.signal },
    );
    if (ab.signal.aborted) return;
    if (v.id !== src.value!.id || v.projectId !== props.pid || !v.available)
      throw Error("不能核对票据可勾稽余额。");
    sourcePreview.value = v;
  });
}
const eligibleParts = computed(() =>
  parts.value.filter(
    (p) =>
      p.partyId === f.value.party &&
      p.direction === f.value.direction &&
      !p.corrected &&
      p.projectId === props.pid &&
      /^\d+$/.test(p.remainingCents || "") &&
      BigInt(p.remainingCents!) > 0n,
  ),
);
const eligibleTickets = computed(() =>
  tickets.value.filter(
    (x) =>
      x.partyId === f.value.party &&
      x.projectId === props.pid &&
      x.paperKind === "BLUE" &&
      x.direction === (inbound.value ? "SALES" : "PURCHASE"),
  ),
);
const eligibleTargets = computed(() =>
  sources.value.filter(
    (x) => (inbound.value ? x.customerId : x.supplierId) === f.value.party,
  ),
);
function date(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Error("请核实实际业务日期。");
  return v;
}
function input() {
  const k = kind.value,
    v = f.value;
  if (!people.value.some(p=>p.id===v.party))
    throw Error(registering.value?"请选择当前项目已授权且有效的往来方。":"请选择当前项目实际应收/应付对应的客户或供应商。");
  const dir = inbound.value ? "RECEIPT" : "PAYMENT",
    ik = inbound.value ? "AR" : "AP";
  if (k === "cash" || k === "allocation") {
    if (!/^CASH-MAN-20\d{2}-(?!000000$)\d{6}$/.test(v.proof))
      throw Error("请填写独立人工回单号 CASH-MAN-年份-六位非零流水。");
    const base = {
        direction: dir,
        partyId: v.party,
        proofReference: v.proof,
        actualDate: date(v.date),
      },
      a = money(v.gross);
    if (k === "cash")
      return {
        ...base,
        totalCents: a,
        parts: [{ projectId: props.pid, amountCents: a }],
      };
    if (
      !src.value ||
      !part.value ||
      !eligibleParts.value.includes(part.value) ||
      !eligibleTargets.value.includes(src.value) ||
      !src.value.outstandingCents ||
      BigInt(a) > BigInt(src.value.outstandingCents) ||
      BigInt(a) > BigInt(part.value.remainingCents!)
    )
      throw Error("超过项目未核余额或资金分部余额，或往来方不一致。");
    return {
      ...base,
      lines: [
        {
          cashPartId: part.value.id,
          itemKind: ik,
          itemId: src.value.id,
          amountCents: a,
        },
      ],
    };
  }
  const a = amountTriplet(v.net, v.tax, v.gross);
  if (k === "invoice") {
    if (
      !/^\d{1,32}$/.test(v.number) ||
      (v.code && !/^\d{1,32}$/.test(v.code)) ||
      !v.paperType
    )
      throw Error("请核对原纸票类型、数字票号及代码。");
    const taxRateBps = scaled(v.rate, 2, true);
    if (BigInt(taxRateBps) > 10000n) throw Error("税率超过100%。");
    return {
      direction: inbound.value ? "SALES" : "PURCHASE",
      paperKind: "BLUE",
      partyId: v.party,
      invoiceType: v.paperType,
      invoiceNumber: v.number,
      invoiceCode: v.code || null,
      issueDate: date(v.date),
      ...a,
      lines: [{ projectId: props.pid, taxRateBps, ...a }],
    };
  }
  const t = paper.value,
    p = sourcePreview.value;
  if (
    !t ||
    !p ||
    p.id !== v.item ||
    !eligibleTickets.value.includes(t) ||
    p.partyId !== v.party ||
    p.taxRateBps !== t.taxRateBps ||
    p.sourceVersion === undefined ||
    !p.available
  )
    throw Error("请重新核对同项目同往来方、税率及真实可勾稽余额。");
  for (const k of ["grossCents", "netCents", "taxCents"] as const)
    if (BigInt(a[k]) > BigInt(p.available[k]))
      throw Error("超出来源剩余票据额度，请按票面重新核对。");
  return {
    kind: "MATCH",
    lines: [
      {
        invoiceLineId: t.id,
        itemKind: ik,
        itemId: p.id,
        expectedSourceVersion: p.sourceVersion,
        ...a,
      },
    ],
  };
}
async function submit(op: "create" | "approve" | "post") {
  if (!kind.value || !confirmed.value || !available.value) return;
  await work(async () => {
    const k = kind.value!;
    let path = scope[k],
      body: object;
    if (op === "create") {
      if (!creating.value || !roles.includes("FINANCE")) return;
      body = input();
    } else {
      if (!hold(op) || !active.value) return;
      path += "/" + active.value.id + "/" + op;
      body = { expectedVersion: active.value.version, manualReviewed: true };
    }
    const v = await scopedCommand(path, uid, body);
    if (ab.signal.aborted) return;
    if (!validId(v.id) || !v.requestId)
      throw Error("尚未取得对应内部单据回执。");
    ack.value =
      deskNames[k] +
      " · " +
      v.id +
      " · " +
      v.status +
      "。仅管理账登记，不是银行收付款或税控开票。";
    busy.value = false;
    await select(k);
  });
}
onUnmounted(() => ab.abort());
</script>
<template>
  <section v-if="allowed" class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">收付核销与发票勾稽 · 双轨分开</h3>
    </div>
    <div class="panel-body fields">
      <p>
        纸票额度不等于现金余额。这里只登记已发生的人工凭证，不发起网银、支付、开票或退款。首版表单单次处理当前项目的一行；不把跨项目回单拆成多个真实回单。
      </p>
      <div class="filters">
        <button
          class="btn"
          v-for="(n, k) in deskNames"
          :key="k"
          :disabled="busy"
          @click="select(k)"
        >
          {{ n }}
        </button>
      </div>
      <p role="alert" v-if="err" class="alert-bar alert-warn">{{ err }}</p>
      <p role="status" v-if="ack">{{ ack }}</p>
      <template v-if="kind && available"
        ><p v-if="kind === 'cash' || kind === 'invoice'" class="muted">
          下表是本人对整单所有项目都具备权限的往来单。单一项目余额不等于整笔银行余额。
        </p>
        <button
          v-if="roles.includes('FINANCE')"
          class="btn"
          @click="create"
          :disabled="busy"
        >
          新建{{ deskNames[kind] }}
        </button>
        <p v-if="!list.length && !busy">本范围没有此类记录。</p>
        <div v-for="r in list" :key="r.id" class="filters">
          <span class="word-break"
            >{{ r.invoiceNumber || r.proofReference || r.id }} ·
            {{ r.status }} ·
            {{ decimal(r.totalCents || r.grossCents || r.amountCents, 2) }}
            元</span
          ><button class="btn btn-xs" @click="open(r)" :disabled="busy">
            核对原单
          </button>
        </div>
        <button v-if="cursor" class="btn" @click="select(kind, true)">
          下一批登记
        </button></template
      >
      <template v-if="active"
        ><h4>核对原单与实际凭据</h4>
        <p
          v-if="kind === 'match' && active.reviewCandidate === undefined"
          class="alert-bar alert-warn"
        >
          此服务版本未提供本人独立审核／过账资格，当前只读；不猜测可操作性。
        </p>
        <p class="word-break">
          原单 {{ active.id }} · 闭环状态 {{ active.status }} · 当前版本
          {{ active.version }} · 凭据
          {{ active.proofReference || active.invoiceNumber || "见下列原行" }}
        </p>
        <p
          v-for="l in active.lines || active.parts || []"
          :key="l.id"
          class="word-break"
        >
          来源 {{ l.itemId || l.projectId || l.id }} · 金额
          {{ decimal(l.amountCents || l.grossCents, 2) }} 元
        </p></template
      >
      <fieldset
        v-if="creating"
        :disabled="busy"
        @input="confirmed = false"
        @change="confirmed = false"
      >
        <legend>按实际原件逐项录入</legend>
        <div class="filters">
          <label
            >方向<select
              class="input"
              v-model="f.direction"
              @change="changeDir"
            >
              <option value="RECEIPT">销售／收款／应收</option>
              <option value="PAYMENT">采购／付款／应付</option>
            </select></label
          ><label
            >当前项目往来方<select
              class="input"
              v-model="f.party"
              @change="
                f.item = '';
                f.ticket = '';
                f.part = '';
                sourcePreview = null;
              "
            >
              <option value="">{{registering?"请选择有效往来主档":"请选择实际来源对应方"}}</option>
              <option v-for="p in people" :key="p.id" :value="p.id">{{ p.label }}</option>
            </select></label
          >
          <small v-if="!busy&&!people.length">{{registering?(counterpartyLoaded?"当前无授权有效往来方，不能登记。":"尚未取得真实往来主档，不能登记。"):"目前没有相应实际应收应付来源，不能核销或勾稽。"}}</small>
          <template v-if="kind === 'allocation' || kind === 'match'"
            ><label
              >债权债务原子项<select
                class="input"
                v-model="f.item"
                @change="preview"
              >
                <option value="">请选择</option>
                <option v-for="s in eligibleTargets" :key="s.id" :value="s.id">
                  {{ s.id }} · 现金未核 {{ decimal(s.outstandingCents, 2) }} 元
                </option>
              </select></label
            ><label v-if="kind === 'allocation'"
              >已过账资金分部<select class="input" v-model="f.part">
                <option value="">请选择</option>
                <option v-for="p in eligibleParts" :key="p.id" :value="p.id">
                  {{ p.id }} · 可用 {{ decimal(p.remainingCents, 2) }} 元
                </option>
              </select></label
            ><label v-else
              >项目蓝票行<select class="input" v-model="f.ticket">
                <option value="">请选择</option>
                <option v-for="p in eligibleTickets" :key="p.id" :value="p.id">
                  {{ p.invoiceNumber }} · 票面 {{ decimal(p.grossCents, 2) }} 元
                </option>
              </select></label
            ></template
          >
          <label v-if="kind !== 'match'"
            >发生／出票日期<input
              class="input"
              type="date"
              v-model="f.date" /></label
          ><label v-if="kind === 'cash' || kind === 'allocation'"
            >独立人工回单号<input
              class="input"
              v-model.trim="f.proof"
              placeholder="CASH-MAN-年份-六位流水" /></label
          ><template v-if="kind === 'invoice'"
            ><label
              >纸票类型<select class="input" v-model="f.paperType">
                <option value="">请选择</option>
                <option value="PAPER_ORDINARY">纸质普票</option>
                <option value="PAPER_SPECIAL">纸质专票</option>
                <option value="ELECTRONIC_ORDINARY">电子普票</option>
                <option value="ELECTRONIC_SPECIAL">电子专票</option>
              </select></label
            ><label>票号<input class="input" v-model.trim="f.number" /></label
            ><label
              >票码（如适用）<input
                class="input"
                v-model.trim="f.code" /></label
            ><label
              >税率 %<input
                class="input"
                inputmode="decimal"
                v-model="f.rate" /></label></template
          ><label
            >金额／价税合计（元）<input
              class="input"
              v-model.trim="f.gross"
              inputmode="decimal" /></label
          ><template v-if="kind === 'match' || kind === 'invoice'"
            ><label
              >未税额（元）<input
                class="input"
                v-model.trim="f.net"
                inputmode="decimal" /></label
            ><label
              >税额（元）<input
                class="input"
                v-model.trim="f.tax"
                inputmode="decimal" /></label
          ></template>
        </div>
        <p v-if="sourcePreview?.available">
          原项尚可勾稽
          {{ decimal(sourcePreview.available.grossCents, 2) }}
          元；不使用现金未核额替代。
        </p>
        <div class="filters">
          <button
            v-for="n in ['source', 'part', 'ticket','counterparty'] as const"
            v-show="more.get(n)"
            :key="n"
            class="btn"
            @click="work(() => loadSets(n))"
          >
            更多{{
              n==="counterparty"?"有效往来方":n === "source" ? "往来项" : n === "part" ? "资金分部" : "票行"
            }}
          </button>
        </div>
      </fieldset>
      <template v-if="creating || hold('approve') || hold('post')"
        ><label
          ><input
            type="checkbox"
            v-model="confirmed"
            :disabled="busy"
          />本人已核对原件、项目、往来方、金额及原始记录；送审不等于过账。</label
        ><button
          v-if="creating"
          class="btn btn-primary"
          :disabled="busy || !confirmed || !people.some(x=>x.id===f.party)"
          @click="submit('create')"
        >
          登记并送独立审核</button
        ><button
          v-if="hold('approve')"
          class="btn btn-primary"
          :disabled="busy || !confirmed"
          @click="submit('approve')"
        >
          独立审核原件</button
        ><button
          v-if="hold('post')"
          class="btn btn-primary"
          :disabled="busy || !confirmed"
          @click="submit('post')"
        >
          独立管理账过账
        </button></template
      >
    </div>
  </section>
</template>
