<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import { api, decimal } from "./api.js";
import { friendly } from "./ScopedCommand";
import { pageOptions, scaled, type Pick } from "./order-entry";
import { draftWrite } from "./draft-client";
const p = defineProps<{ pid: string; uid: string }>(),
  emit = defineEmits<{ expired: [] }>();
const base = "/api/v1/delivery/projects/" + p.pid,
  master = "/api/v1/core/master/projects/" + p.pid + "/",
  ab = new AbortController(),
  skus = ref<(Pick & { baseUnitId?: string; baseUnitVersion?: string })[]>([]),
  cs = ref<Pick[]>([]),
  gs = ref<{ id: string; label: string }[]>([]),
  sku = ref(""),
  customer = ref(""),
  grade = ref(""),
  tier = ref("PROJECT_BASE"),
  price = ref(""),
  rate = ref(""),
  from = ref(""),
  to = ref(""),
  ok = ref(false),
  err = ref(""),
  ack = ref(""),
  busy = ref(false),
  list = ref<
    {
      ruleId: string;
      version: string;
      tier: string;
      validFrom: string;
      validUntilExclusive: string | null;
      effectiveState: string;
      basePriceE4: string;
    }[]
  >([]),
  next = ref<null | { afterId: string; afterVersion: string }>(null),
  inbox = ref<
    {
      objectId: string;
      version: string;
      mayReview: boolean;
      details: Record<string, string | null>;
    }[]
  >([]),
  after = ref("");
const tierName: Record<string, string> = {
  PROJECT_BASE: "项目基础价",
  CUSTOMER_GRADE: "客户等级价",
  CUSTOMER_GUIDANCE: "客户指导价",
  CONTRACT: "客户合同价",
};
const capMore = ref(false);
async function run(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  err.value = "";
  try {
    await fn();
  } catch (e) {
    if (!ab.signal.aborted) {
      if ((e as { status?: number }).status === 401) emit("expired");
      else err.value = friendly(e);
    }
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
async function pending(more = false) {
  const d = await api(
    base +
      "/approval-inbox?kind=PRICE&limit=30" +
      (more && after.value ? "&after=" + after.value : ""),
    { signal: ab.signal },
  );
  if (!Array.isArray(d.items)) throw Error("待办形状异常。");
  if (!ab.signal.aborted) {
    inbox.value = more ? [...inbox.value, ...d.items] : d.items;
    after.value = d.next || "";
  }
}
onMounted(() =>
  run(async () => {
    const [s, c] = await Promise.all([
      pageOptions(master + "skus", api, ab.signal),
      pageOptions(master + "customers", api, ab.signal),
    ]);
    if (ab.signal.aborted) return;
    skus.value = s;
    cs.value = c;
    await pending();
  }),
);
onUnmounted(() => ab.abort());
async function grades() {
  if (tier.value !== "CUSTOMER_GRADE" || gs.value.length) return;
  await run(async () => {
    const a = await api("/api/v1/core/master/customer-grades?limit=100", {
      signal: ab.signal,
    });
    if (!ab.signal.aborted) {
      gs.value = a.items.map(
        (g: { id: string; gradeId?: string; label: string }) => ({
          id: g.gradeId || g.id,
          label: g.label,
        }),
      );
      capMore.value = a.items.length === 100;
    }
  });
}
async function rules(more = false) {
  if (!sku.value) return;
  const cursor =
    more && next.value
      ? "&afterId=" +
        next.value.afterId +
        "&afterVersion=" +
        next.value.afterVersion
      : "";
  const r = await api(
    base + "/prices/rules?limit=30&skuId=" + sku.value + cursor,
    { signal: ab.signal },
  );
  if (!ab.signal.aborted) {
    list.value = more ? [...list.value, ...r.items] : r.items;
    next.value = r.next;
  }
}
async function propose() {
  await run(async () => {
    const s = skus.value.find((x) => x.id === sku.value);
    if (!ok.value || !s?.baseUnitId || !s.baseUnitVersion || !from.value)
      throw Error("请选择有效商品并核对基本单位与生效日。");
    const t = tier.value;
    if (
      ((t === "CONTRACT" || t === "CUSTOMER_GUIDANCE") && !customer.value) ||
      (t === "CUSTOMER_GRADE" && !grade.value)
    )
      throw Error("请选择实际适用的客户或等级。");
    if (to.value && to.value <= from.value) throw Error("截止日须晚于生效日。");
    const tax = scaled(rate.value, 2, true);
    if (BigInt(tax) > 10000n) throw Error("税率超过100%。");
    const a = await draftWrite(
      base + "/prices/proposals",
      p.uid,
      {
        ruleId: null,
        terms: {
          version: "1",
          skuId: s.id,
          baseUnitId: s.baseUnitId,
          baseUnitVersion: s.baseUnitVersion,
          tier: t,
          customerId:
            t === "CONTRACT" || t === "CUSTOMER_GUIDANCE"
              ? customer.value
              : null,
          gradeId: t === "CUSTOMER_GRADE" ? grade.value : null,
          validFrom: from.value,
          validUntilExclusive: to.value || null,
          taxRateBps: tax,
          basis: { kind: "FIXED", priceE4: scaled(price.value, 4) },
        },
      },
      (r) => r.event === "REQUESTED" && typeof r.ruleId === "string",
    );
    if (ab.signal.aborted) return;
    ack.value = "已提交价格条款 " + a.ruleId + "，待另一位店主审批。";
    ok.value = false;
    await pending();
  });
}
async function decide(r: (typeof inbox.value)[number], yes: boolean) {
  await run(async () => {
    if (!r.mayReview || !ok.value) return;
    const v = await draftWrite(
      base + "/prices/" + r.objectId + "/" + (yes ? "approve" : "reject"),
      p.uid,
      { version: r.version },
      (x) =>
        x.event === (yes ? "APPROVED" : "REJECTED") && x.ruleId === r.objectId,
    );
    if (ab.signal.aborted) return;
    ack.value = (yes ? "已批准价格条款 " : "已驳回价格条款 ") + v.ruleId;
    ok.value = false;
    await pending();
    if (sku.value) await rules();
  });
}
</script>
<template>
  <article class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">客户价格规则 · 固定单价与独立审批</h3>
    </div>
    <div class="panel-body fields">
      <p>
        优先采用合同价、客户指导价、客户等级价、项目基础价。仅服务器当前批准且生效的价格用于生成草稿。
      </p>
      <fieldset :disabled="busy" @input="ok = false" @change="ok = false">
        <div class="filters">
          <label
            >定价商品<select
              class="input"
              v-model="sku"
              @change="
                list = [];
                next = null;
                run(() => rules());
              "
            >
              <option value="">请选择</option>
              <option v-for="s in skus" :key="s.id" :value="s.id">
                {{ s.name || s.code }}
              </option>
            </select></label
          ><label
            >价格层级<select class="input" v-model="tier" @change="grades">
              <option v-for="(title, k) in tierName" :key="k" :value="k">
                {{ title }}
              </option>
            </select></label
          ><label v-if="tier === 'CONTRACT' || tier === 'CUSTOMER_GUIDANCE'"
            >适用客户<select v-model="customer" class="input">
              <option value="">请选择</option>
              <option v-for="x in cs" :key="x.id" :value="x.id">
                {{ x.name || x.code }}
              </option>
            </select></label
          ><label v-if="tier === 'CUSTOMER_GRADE'"
            >适用等级<select v-model="grade" class="input">
              <option value="">请选择</option>
              <option v-for="g in gs" :value="g.id" :key="g.id">
                {{ g.label }}
              </option></select
            ><small v-if="capMore"
              >当前显示首100条，未列等级不可用于此表单。</small
            ></label
          ><label
            >含税基本单位价（元）<input
              class="input"
              inputmode="decimal"
              v-model.trim="price" /></label
          ><label
            >税率（%）<input
              class="input"
              inputmode="decimal"
              v-model.trim="rate" /></label
          ><label
            >生效日<input type="date" class="input" v-model="from" /></label
          ><label
            >截止日（不含，可空）<input type="date" class="input" v-model="to"
          /></label>
        </div>
      </fieldset>
      <label
        ><input type="checkbox" v-model="ok" />本人已核对条款及适用范围</label
      ><button class="btn" :disabled="busy || !ok" @click="propose">
        提交价格条款
      </button>
      <p v-if="err" class="alert-bar alert-warn" role="alert">{{ err }}</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <h4>待批价格条款</h4>
      <div
        v-for="r in inbox"
        :key="r.objectId + ':' + r.version"
        class="panel-body"
      >
        <p>
          {{ tierName[r.details.tier || ""] }} · {{ r.details.sku_id }} ·
          {{ decimal(r.details.base_price_e4, 4) }} 元 · 起始
          {{ r.details.valid_from }} · 至
          {{ r.details.valid_until_exclusive || "未设截止" }} · 税率
          {{ decimal(r.details.tax_rate_bps, 2) }}% · 客户/等级
          {{ r.details.customer_id || r.details.grade_id || "项目范围" }}
        </p>
        <span v-if="!r.mayReview">本人提出，不可自审。</span
        ><template v-else
          ><button class="btn" :disabled="busy || !ok" @click="decide(r, true)">
            独立批准此版本</button
          ><button
            class="btn"
            :disabled="busy || !ok"
            @click="decide(r, false)"
          >
            驳回此版本
          </button></template
        >
      </div>
      <button class="btn" v-if="after" @click="run(() => pending(true))">
        更多待批
      </button>
      <h4>已批准价格</h4>
      <p v-for="r in list" :key="r.ruleId + ':' + r.version">
        {{ tierName[r.tier] }} · {{ r.effectiveState }} · {{ r.validFrom }} 至
        {{ r.validUntilExclusive || "未设截止" }} ·
        {{ decimal(r.basePriceE4, 4) }} 元
      </p>
      <button class="btn" v-if="next" @click="run(() => rules(true))">
        更多价格
      </button>
    </div>
  </article>
</template>
