<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from "vue";
import { api, decimal } from "./api.js";
import { friendly } from "./ScopedCommand";
import { pageOptions, type Pick } from "./order-entry";
import { draftWrite, readPick, row, textInput, type Row } from "./draft-client";
const p = defineProps<{
    pid: string;
    wid: string;
    uid: string;
    smart: boolean;
  }>(),
  emit = defineEmits<{ expired: [] }>();
const mast = "/api/v1/core/master/projects/" + p.pid + "/",
  proxy = "/api/v1/delivery/projects/" + p.pid + "/draft-intents",
  intake = "/api/v1/smart/projects/" + p.pid + "/text-intake";
const ab = new AbortController(),
  customers = ref<Pick[]>([]),
  skus = ref<Pick[]>([]),
  units = ref<Record<string, Pick[]>>({}),
  customer = ref(""),
  day = ref(""),
  source = ref(""),
  task = ref(""),
  version = ref(""),
  lines = ref<Row[]>(p.smart ? [] : [row(1)]),
  ok = ref(false),
  busy = ref(false),
  err = ref(""),
  note = ref(""),
  review = ref<null | {
    finger: string;
    version: string;
    intent: string;
    gross: string;
    deltas: {
      line: number;
      differenceCents: string | null;
      systemGrossCents: string;
    }[];
  }>(null),
  done = ref("");
let snapshot: ReturnType<typeof textInput> | null = null;
async function work(fn: () => Promise<void>) {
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
const get = (t: string) => pageOptions(mast + t, api, ab.signal);
onMounted(() =>
  work(async () => {
    const [a, b] = await Promise.all([get("customers"), get("skus")]);
    if (!ab.signal.aborted) {
      customers.value = a;
      skus.value = b;
    }
  }),
);
onUnmounted(() => ab.abort());
function clear() {
  ok.value = false;
  review.value = null;
  snapshot = null;
}
async function changeSku(r: Row) {
  clear();
  r.unit = "";
  await loadUnits(r.sku);
}
async function loadUnits(s: string) {
  if (!s || units.value[s]) return;
  try {
    const u = await get("skus/" + s + "/units");
    if (!ab.signal.aborted) units.value[s] = u;
  } catch (e) {
    if (!ab.signal.aborted) err.value = friendly(e);
  }
}
async function choose(r: Row) {
  const a = r.choices.find((x) => x.aliasId === r.aliasId);
  if (a?.skuId && a.unitId) {
    r.sku = a.skuId;
    await loadUnits(r.sku);
    r.unit = a.unitId;
  }
  clear();
}
async function capture() {
  await work(async () => {
    if (!customer.value || !source.value.trim())
      throw Error("请选择客户并粘贴本人有权处理的文字。");
    if (!task.value) {
      const x = await draftWrite(
        intake,
        p.uid,
        {
          customerId: customer.value,
          warehouseId: p.wid,
          sourceText: source.value,
        },
        (z) => typeof z.taskId === "string" && z.orderCreated === false,
      );
      if (ab.signal.aborted) return;
      task.value = x.taskId;
      version.value = x.version;
    }
    const v = await api(intake + "/" + task.value + "/" + version.value, {
      signal: ab.signal,
    });
    if (ab.signal.aborted) return;
    if (
      v.customerId !== customer.value ||
      v.warehouseId !== p.wid ||
      !Array.isArray(v.parse?.rows)
    )
      throw Error("当前项目原文任务不匹配。");
    source.value = v.rawText;
    const raw = String(v.rawText).split(/\r\n?|\n/);
    lines.value = v.parse.rows.map(
      (z: {
        line: number;
        kind: string;
        choices: Row["choices"];
        enteredQtyE3: string | null;
      }) => ({
        ...row(z.line),
        kind: z.kind,
        raw: raw[z.line - 1] ?? "",
        choices: z.choices,
        qty: z.enteredQtyE3 ? decimal(z.enteredQtyE3, 3) : "",
      }),
    );
    note.value = "原文已登记为待人工逐行确认的任务，未生成订单。";
  });
}
async function preview() {
  await work(async () => {
    if (!customer.value || !day.value)
      throw Error("请选择当前客户、配送日期并逐行核对。");
    clear();
    if (p.smart) {
      const b = textInput(
          version.value,
          day.value,
          customer.value,
          lines.value,
        ),
        v = await draftWrite(
          intake + "/" + task.value + "/review",
          p.uid,
          b,
          (z) => typeof z.reviewFingerprint === "string",
        );
      if (ab.signal.aborted) return;
      snapshot = b;
      review.value = {
        finger: v.reviewFingerprint,
        version: version.value,
        intent: task.value,
        gross: v.plan.grossCents,
        deltas: v.deltas,
      };
    } else {
      const picks = lines.value.map(readPick);
      const v = await draftWrite(
        proxy,
        p.uid,
        {
          customerId: customer.value,
          warehouseId: p.wid,
          deliveryDate: day.value,
          picks,
        },
        (z) => typeof z.fingerprint === "string" && z.orderCreated === false,
      );
      if (ab.signal.aborted) return;
      review.value = {
        finger: v.fingerprint,
        intent: v.intentId,
        version: v.version,
        gross: v.plan.grossCents,
        deltas: [],
      };
    }
    note.value = "报价按当前授权规则重算。请核对，不会自动送审或出库。";
  });
}
async function submit() {
  await work(async () => {
    const v = review.value;
    if (!v || !ok.value) return;
    const b =
      p.smart && snapshot
        ? {
            ...snapshot,
            confirmation: {
              reviewFingerprint: v.finger,
              taskVersion: v.version,
              reviewedLineRefs: snapshot.picks.map((l) => l.lineRef),
              totalsChecked: true,
            },
          }
        : { fingerprint: v.finger };
    const result = await draftWrite(
      (p.smart ? intake : proxy) + "/" + v.intent + "/confirm",
      p.uid,
      b,
      (x) => x.status === "DRAFT" && typeof x.id === "string",
    );
    if (ab.signal.aborted) return;
    done.value = result.id;
    note.value =
      "已写入正式销售订单池，状态仅为草稿。未预占、未出库、未产生应收。";
  });
}
const selectable = (r: Row) => r.kind === "MANUAL" || r.kind === "ITEM_HINT";
const locked = computed(() => busy.value || !!done.value);
</script>
<template>
  <article class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">
        {{ smart ? "智能工具 · 文字采集与逐行确认" : "配送中心 · 代客录单" }}
      </h3>
      <span class="badge badge-info">仅草稿</span>
    </div>
    <div class="panel-body fields">
      <p v-if="smart">
        只处理你主动粘贴的材料。图片识别及云端增强当前未开放，不上传外部聊天。
      </p>
      <fieldset :disabled="locked">
        <div class="filters">
          <label
            >订单客户<select
              class="input"
              v-model="customer"
              @change="clear"
              :disabled="!!task"
            >
              <option value="">请选择项目客户</option>
              <option v-for="c in customers" :key="c.id" :value="c.id">
                {{ c.name || c.code }}
              </option>
            </select></label
          ><label
            >配送日期<input
              type="date"
              class="input"
              v-model="day"
              @input="clear"
          /></label>
        </div>
        <template v-if="smart"
          ><label
            >粘贴订单原文<textarea
              class="input"
              v-model="source"
              :readonly="!!task"
              rows="4"
              maxlength="32768"
            /></label
          ><button class="btn" v-if="!task || !lines.length" @click="capture">
            {{ task ? "重新读取原文任务" : "创建文字任务" }}
          </button></template
        >
        <div
          v-for="(r, i) in lines"
          :key="r.key"
          class="panel-body fields"
          @change="clear"
          @input="clear"
        >
          <strong>第 {{ r.line }} 行</strong
          ><template v-if="smart"
            ><p>{{ r.raw }}</p>
            <label
              >本行操作<select v-model="r.action" class="input">
                <option value="">请逐行决定</option>
                <template v-if="selectable(r)"
                  ><option value="KEEP">保留为商品</option>
                  <option value="DROP">剔除本行</option></template
                >
                <option v-else value="NOTE">确认为备注／客户信息</option>
              </select></label
            ><label v-if="r.choices.length"
              >正式别名<select
                v-model="r.aliasId"
                class="input"
                @change="choose(r)"
              >
                <option value="">人工匹配，不使用推荐</option>
                <option
                  v-for="a in r.choices"
                  :key="a.aliasId"
                  :value="a.aliasId"
                >
                  {{ a.aliasId }} · 版本 {{ a.aliasVersion }}
                </option>
              </select></label
            ><label v-if="r.kind === 'CUSTOMER_HINT' && !r.aliasId"
              ><input
                type="checkbox"
                v-model="r.customerChecked"
              />本人确认原文客户就是上方所选客户</label
            ><label
              >人工核对依据<input
                class="input"
                v-model.trim="r.reason"
                maxlength="256" /></label
          ></template>
          <div class="filters" v-if="!smart || r.action === 'KEEP'">
            <label
              >商品<select
                class="input"
                aria-label="商品"
                v-model="r.sku"
                @change="changeSku(r)"
              >
                <option value="">请选择</option>
                <option v-for="s in skus" :key="s.id" :value="s.id">
                  {{ s.name || s.code }}
                </option>
              </select></label
            ><label
              >正式单位<select
                class="input"
                aria-label="正式单位"
                v-model="r.unit"
              >
                <option value="">请选择</option>
                <option
                  v-for="u in units[r.sku] || []"
                  :key="u.id"
                  :value="u.id"
                >
                  {{ u.name || u.code }}
                </option>
              </select></label
            ><label
              >数量<input
                class="input"
                v-model.trim="r.qty"
                inputmode="decimal" /></label
            ><button
              class="btn"
              v-if="!smart && lines.length > 1"
              @click="
                lines.splice(i, 1);
                clear();
              "
            >
              移除本行
            </button>
          </div>
        </div>
        <button
          v-if="!smart"
          class="btn"
          @click="
            lines.push(row((lines.at(-1)?.line || 0) + 1));
            clear();
          "
        >
          添加商品行</button
        ><button v-if="!smart || lines.length" class="btn" @click="preview">
          系统重算并预览
        </button>
      </fieldset>
      <p v-if="err" role="alert" class="alert-bar alert-warn">{{ err }}</p>
      <p v-if="note" role="status">{{ note }} {{ done }}</p>
      <div v-if="review && !done" class="panel-body">
        <h4>报价核对 · 系统总额 {{ decimal(review.gross, 2) }} 元</h4>
        <p v-for="d in review.deltas" :key="d.line">
          第 {{ d.line }} 行：系统
          {{ decimal(d.systemGrossCents, 2) }} 元；原文与系统差额
          {{
            d.differenceCents === null
              ? "原文未注明"
              : decimal(d.differenceCents, 2) + " 元"
          }}
        </p>
        <label
          ><input
            type="checkbox"
            v-model="ok"
          />已核对所有保留行与系统重算金额</label
        ><button
          class="btn btn-primary"
          :disabled="!ok || busy"
          @click="submit"
        >
          确认写入销售订单草稿
        </button>
      </div>
    </div>
  </article>
</template>
