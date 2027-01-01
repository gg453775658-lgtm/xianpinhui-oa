<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { acquireIntent, completeIntent, PendingDifferent } from "./intent";
import { api, messageFor } from "./api.js";
import {
  freshRow,
  buildOrderRows,
  pageOptions,
  checkBasis,
  type Mode,
  type Pick,
  type InputRow,
} from "./order-entry";
const props = defineProps<{ mode: Mode; projectId: string; userId: string }>(),
  emit = defineEmits<{ created: [id: string]; expired: []; close: [] }>();
const purchase = computed(() => props.mode === "purchase"),
  base = "/api/v1/core/master/projects/" + props.projectId;
const parties = ref<Pick[]>([]),
  warehouses = ref<Pick[]>([]),
  skus = ref<Pick[]>([]),
  makers = ref<Pick[]>([]),
  units = ref<Record<string, Pick[]>>({});
const party = ref(""),
  wh = ref(""),
  date = ref(""),
  basis = ref(""),
  lines = ref<InputRow[]>([freshRow()]),
  error = ref(""),
  busy = ref(false),
  ready = ref(false),
  unknown = ref(false);
const abort = new AbortController();
let makerRequest = 0,
  lockedBody: object | null = null,
  lockedKey = "",
  slot = "";
async function choices(path: string) {
  return pageOptions(base + "/" + path, api, abort.signal);
}
function handle(e: unknown) {
  const x = e as { status?: number; message?: string };
  if (abort.signal.aborted) return;
  if (x.status === 401) return emit("expired");
  error.value =
    typeof x.status === "number" ? messageFor(x) : x.message || "档案不可用。";
}
async function load() {
  error.value = "";
  try {
    const [p, w, s] = await Promise.all([
      choices(purchase.value ? "suppliers" : "customers"),
      choices("warehouses"),
      choices("skus"),
    ]);
    if (abort.signal.aborted) return;
    parties.value = p;
    warehouses.value = w;
    skus.value = s;
    ready.value = true;
  } catch (e) {
    handle(e);
  }
}
async function loadMakers() {
  const n = ++makerRequest;
  makers.value = [];
  for (const row of lines.value) row.manufacturerId = "";
  if (!purchase.value || !party.value) return;
  try {
    const a = await choices("suppliers/" + party.value + "/manufacturers");
    if (n === makerRequest && !abort.signal.aborted) makers.value = a;
  } catch (e) {
    if (n === makerRequest) handle(e);
  }
}
async function pickSku(row: InputRow) {
  row.unitId = "";
  row.version = "";
  const sid = row.skuId;
  if (!sid || units.value[sid]) return;
  try {
    const a = await choices("skus/" + sid + "/units");
    if (!abort.signal.aborted) units.value[sid] = a;
  } catch (e) {
    handle(e);
  }
}
function pickUnit(row: InputRow) {
  row.version =
    units.value[row.skuId]?.find((x) => x.id === row.unitId)?.unitVersion || "";
}
async function save() {
  if (busy.value || !ready.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (!lockedBody) {
      if (!party.value || !wh.value || !date.value)
        throw Error("请先完整选择往来方、仓库和计划日期。");
      const l = buildOrderRows(props.mode, lines.value);
      lockedBody = {
        ...(purchase.value
          ? { supplierId: party.value, warehouseId: wh.value }
          : {
              customerId: party.value,
              plannedWarehouseId: wh.value,
              basisReference: checkBasis(basis.value.trim()),
            }),
        plannedDeliveryDate: date.value,
        lines: l,
      };
      const intent = await acquireIntent(
        props.userId + ":" + props.projectId + ":" + props.mode,
        lockedBody,
      );
      lockedKey = intent.key;
      slot = intent.slot;
    }
    busy.value = true;
    const d = await api(
      "/api/v1/core/projects/" +
        props.projectId +
        "/" +
        (purchase.value ? "purchase-orders" : "sales-orders"),
      { method: "POST", key: lockedKey, body: lockedBody },
    );
    if (!d.id || d.status !== "DRAFT") throw Error("未取得草稿回执。");
    completeIntent(slot, lockedKey);
    if (!abort.signal.aborted) {
      unknown.value = false;
      emit("created", d.id);
    }
  } catch (e) {
    if (abort.signal.aborted) return;
    const x = e as { status?: number };
    if (e instanceof PendingDifferent) {
      lockedBody = null;
      lockedKey = "";
      handle(e);
    } else if (lockedBody && lockedKey && (!x.status || x.status >= 500)) {
      unknown.value = true;
      error.value =
        "写入结果未确定。先核对单据列表，或使用同一请求号重查（不会再次新建）。";
    } else {
      if (slot && lockedKey) completeIntent(slot, lockedKey);
      lockedBody = null;
      lockedKey = "";
      handle(e);
    }
  } finally {
    if (!abort.signal.aborted) busy.value = false;
  }
}
onMounted(load);
onUnmounted(() => abort.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">
        {{ purchase ? "采购制单" : "手工销售制单" }} · 新建草稿
      </h3>
      <button
        class="btn btn-xs"
        :disabled="busy || unknown"
        @click="emit('close')"
      >
        取消制单
      </button>
    </div>
    <form class="panel-body fields" @submit.prevent="save">
      <p class="muted">
        使用当前项目已经授权的档案；数量、单价、税率均由经办人核对。草稿不扣库存、不产生应收或付款。
      </p>
      <p v-if="error" class="alert-bar alert-warn" role="alert">{{ error }}</p>
      <button v-if="!ready && error" type="button" @click="load">
        重新加载档案
      </button>
      <fieldset :disabled="busy || unknown || !ready">
        <div class="filters">
          <label
            >{{ purchase ? "供应商" : "客户"
            }}<select
              class="input"
              :aria-label="purchase ? '供应商' : '客户'"
              v-model="party"
              @change="loadMakers"
              required
            >
              <option value="">请选择</option>
              <option v-for="v in parties" :value="v.id" :key="v.id">
                {{ v.name || v.code }}
              </option>
            </select></label
          >
          <label
            >计划仓库<select
              aria-label="计划仓库"
              class="input"
              v-model="wh"
              required
            >
              <option value="">请选择</option>
              <option v-for="v in warehouses" :value="v.id" :key="v.id">
                {{ v.name || v.code }}
              </option>
            </select></label
          >
          <label
            >计划日期<input
              class="input"
              type="date"
              v-model="date"
              required /></label
          ><label v-if="!purchase"
            >手工业务凭据号<input
              class="input"
              v-model.trim="basis"
              placeholder="SO-MAN-年份-流水号"
              maxlength="18"
              required
          /></label>
        </div>
        <fieldset v-for="(row, i) in lines" :key="row.key" class="order-line">
          <legend>第 {{ i + 1 }} 行</legend>
          <div class="filters">
            <label
              >商品<select
                aria-label="商品"
                class="input"
                v-model="row.skuId"
                @change="pickSku(row)"
                required
              >
                <option value="">请选择</option>
                <option v-for="v in skus" :value="v.id" :key="v.id">
                  {{ v.name || v.code }}
                </option>
              </select></label
            >
            <label
              >单位<select
                aria-label="单位"
                class="input"
                v-model="row.unitId"
                @change="pickUnit(row)"
                required
              >
                <option value="">请选择</option>
                <option
                  v-for="v in units[row.skuId] || []"
                  :value="v.id"
                  :key="v.id"
                >
                  {{ v.name || v.code }} · v{{ v.unitVersion }}
                </option>
              </select></label
            >
            <label v-if="purchase"
              >预计厂家<select
                aria-label="预计厂家"
                class="input"
                v-model="row.manufacturerId"
              >
                <option value="">未指定</option>
                <option v-for="v in makers" :value="v.id" :key="v.id">
                  {{ v.name || v.code }}
                </option>
              </select></label
            >
            <label
              >数量<input
                class="input"
                inputmode="decimal"
                v-model.trim="row.quantity"
                required /></label
            ><label
              >含税单价（元）<input
                class="input"
                inputmode="decimal"
                v-model.trim="row.price"
                required /></label
            ><label
              >税率（%）<input
                class="input"
                inputmode="decimal"
                v-model.trim="row.rate"
                required /></label
            ><button
              class="btn btn-xs"
              type="button"
              :disabled="lines.length === 1"
              @click="lines.splice(i, 1)"
            >
              移除此行
            </button>
          </div>
        </fieldset>
        <button
          type="button"
          class="btn"
          :disabled="lines.length >= 200"
          @click="lines.push(freshRow())"
        >
          添加明细行
        </button>
      </fieldset>
      <button class="btn btn-primary" :disabled="busy || !ready">
        {{ unknown ? "用原请求号重查" : "保存草稿" }}
      </button>
    </form>
  </section>
</template>
