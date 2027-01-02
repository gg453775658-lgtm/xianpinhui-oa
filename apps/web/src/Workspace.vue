<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import DeliveryPrint from "./DeliveryPrint.vue";
import EvidenceDesk from "./EvidenceDesk.vue";
import ScopedZones from "./ScopedZones.vue";
import FinanceDesk from "./FinanceDesk.vue";
import ProjectLedger from "./ProjectLedger.vue";
import ReverseWorkspace from "./ReverseWorkspace.vue";
import FulfillmentDesk from "./modules/delivery/FulfillmentDesk.vue";
import InventoryCount from "./InventoryCount.vue";
import QuarantineRecheck from "./QuarantineRecheck.vue";
import QualityInbox from "./QualityInbox.vue";
import FlowBoard from "./FlowBoard.vue";
import DispositionWork from "./DispositionWork.vue";
import Arrival from "./Arrival.vue";
import SupplierReceiptPerformance from "./SupplierReceiptPerformance.vue";
import OrderDetail from "./OrderDetail.vue";
import OrderComposer from "./OrderComposer.vue";
import { api, decimal, messageFor } from "./api.js";
import { pages, scopePath } from "./catalog.js";
const props = defineProps({ identity: { type: Object, required: true } }),
  emit = defineEmits(["expired"]);
const nav = computed(() =>
  pages.filter((page) =>
    page.roles.some((r) => props.identity.roles.includes(r)),
  ),
);
const pageKey = ref("home"),
  selected = computed(() => nav.value.find((p) => p.key === pageKey.value)),
  projects = ref([]),
  pid = ref(""),
  warehouses = ref([]),
  wid = ref("");
const projectErr = ref(""),
  warehouseErr = ref(""),
  rowsErr = ref(""),
  busy = ref(false),
  rows = ref([]),
  total = ref("0"),
  offset = ref(0),
  cursors = ref([""]),
  index = ref(0);
const detailPath = ref(""),
  composing = ref(false),
  arrivalPanel = ref("");
const canCreate = computed(
  () =>
    pid.value &&
    ((pageKey.value === "purchase" &&
      props.identity.roles.includes("PURCHASER")) ||
      (pageKey.value === "sales" &&
        props.identity.roles.includes("SALESPERSON"))),
);
function onCreated(id) {
  composing.value = false;
  detailPath.value = scopePath(selected.value, pid.value) + "/" + id;
  loadRows();
}
watch(
  [pid, wid, pageKey],
  () => {
    detailPath.value = "";
    composing.value = false;
    arrivalPanel.value = "";
  },
  { flush: "sync" },
);
const loadingP = ref(false),
  loadingW = ref(false),
  pageSize = 25;
let pController, wController, rController;
function fail(e, dst) {
  if (e.name === "AbortError") return;
  if (e.status === 401) emit("expired");
  else dst.value = messageFor(e);
}
function validList(data) {
  if (!Array.isArray(data?.items) || !/^\d+$/.test(data.total))
    throw new Error("Unexpected result");
  return data.items;
}
async function options(path, signal) {
  const found = [];
  let after = "";
  for (;;) {
    const data = await api(
      path +
        "?limit=100" +
        (after ? "&after=" + encodeURIComponent(after) : ""),
      { signal },
    );
    const items = validList(data);
    found.push(...items);
    if (items.length < 100 || BigInt(found.length) >= BigInt(data.total))
      return found;
    const next = items.at(-1)?.id ?? items.at(-1)?.warehouseId;
    if (!next || next === after) throw Error("Invalid page");
    after = next;
  }
}
async function listProjects() {
  pController?.abort();
  const a = new AbortController();
  pController = a;
  pid.value = "";
  projects.value = [];
  projectErr.value = "";
  loadingP.value = true;
  try {
    const items = await options("/api/v1/core/master/projects", a.signal);
    if (!a.signal.aborted) projects.value = items;
  } catch (e) {
    if (!a.signal.aborted) fail(e, projectErr);
  } finally {
    if (!a.signal.aborted) loadingP.value = false;
  }
}
async function listWarehouses() {
  wController?.abort();
  const a = new AbortController();
  wController = a;
  wid.value = "";
  warehouses.value = [];
  warehouseErr.value = "";
  loadingW.value = false;
  if (!pid.value || !selected.value?.warehouse) return;
  loadingW.value = true;
  try {
    const items = await options(
      "/api/v1/core/master/projects/" +
        encodeURIComponent(pid.value) +
        "/warehouses",
      a.signal,
    );
    if (!a.signal.aborted) warehouses.value = items;
  } catch (e) {
    if (!a.signal.aborted) fail(e, warehouseErr);
  } finally {
    if (!a.signal.aborted) loadingW.value = false;
  }
}
async function loadRows(nextIndex = 0) {
  rController?.abort();
  const a = new AbortController();
  rController = a;
  rows.value = [];
  rowsErr.value = "";
  busy.value = false;
  total.value = "0";
  if (nextIndex === 0) cursors.value = [""];
  index.value = nextIndex;
  offset.value = nextIndex * pageSize;
  const pg = selected.value;
  if (
    !pg ||
    ["signed", "reject", "finance", "ledger", "evidence", "printing"].includes(pg.key) ||
    !pid.value ||
    (pg.warehouse && !wid.value)
  )
    return;
  busy.value = true;
  try {
    const cursor = cursors.value[nextIndex];
    if (typeof cursor !== "string") throw Error("No cursor");
    const data = await api(
      scopePath(pg, pid.value, wid.value) +
        "?limit=" +
        pageSize +
        (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
      { signal: a.signal },
    );
    const items = validList(data);
    if (a.signal.aborted) return;
    rows.value = items;
    total.value = data.total;
    const last = items.at(-1)?.id;
    if (
      last &&
      items.length === pageSize &&
      BigInt(offset.value + items.length) < BigInt(data.total)
    )
      cursors.value[nextIndex + 1] = last;
    else cursors.value.length = nextIndex + 1;
  } catch (e) {
    if (!a.signal.aborted) fail(e, rowsErr);
  } finally {
    if (!a.signal.aborted) busy.value = false;
  }
}
watch([pid, pageKey], listWarehouses, { flush: "sync" });
watch([pid, wid, pageKey], () => loadRows(), { flush: "sync" });
onMounted(listProjects);
onUnmounted(() =>
  [pController, wController, rController].forEach((x) => x?.abort()),
);
const statuses = {
  DRAFT: "草稿",
  SUBMITTED: "待审批",
  APPROVED: "已批准",
  OPEN: "待核销",
  CANCELLED: "已撤销",
  REJECTED: "已退回",
  IN_TRANSIT: "在途",
  FULLY_SIGNED: "已签收",
  PARTIALLY_SIGNED: "部分签收",
  QUALIFIED: "合格",
  QUARANTINE: "隔离",
  POSTED: "已过账",
};
function cell(item, c) {
  const v = item[c[0]];
  if (v === null || v === undefined) return "—";
  if (c[2] === "cents") return decimal(v, 2) + " 元";
  if (c[2] === "e3") return decimal(v, 3);
  return statuses[v] || String(v);
}
</script>
<template>
  <div class="workspace-layout">
    <nav aria-label="系统导航">
      <strong>核心 OA</strong
      ><button
        class="nav-btn"
        :class="{ active: pageKey === 'home' }"
        @click="pageKey = 'home'"
      >
        工作台</button
      ><button
        v-for="p in nav"
        :key="p.key"
        class="nav-btn"
        :class="{ active: pageKey === p.key }"
        @click="pageKey = p.key"
      >
        {{ p.title }}
      </button>
    </nav>
    <main class="workspace">
      <div class="section-heading">
        <h2>{{ selected?.title || "工作台" }}</h2>
        <span class="badge badge-info">核心 OA</span>
      </div>
      <section v-if="!selected" class="panel accent">
        <div class="panel-header"><h3 class="panel-title">跨区待办</h3></div>
        <div class="panel-body">
          <p>待办汇总尚未接入，不显示未经核验的件数。</p>
          <h3>本岗位业务入口</h3>
          <div class="filters">
            <button
              v-for="p in nav"
              :key="p.key"
              class="btn"
              @click="pageKey = p.key"
            >
              {{ p.title }}
            </button>
          </div>
          <ScopedZones
            v-if="
              identity.roles.some((r) => ['OWNER', 'SALESPERSON'].includes(r))
            "
            :projects="projects"
            :uid="identity.userId"
            @expired="emit('expired')"
          />
          <FulfillmentDesk :identity="{userId:identity.userId,roles:identity.roles}" @expired="emit('expired')" />
          <InventoryCount v-if="identity.roles.some(r=>['OWNER','FINANCE','WAREHOUSE'].includes(r))" :identity="{userId:identity.userId,roles:identity.roles}" @expired="emit('expired')" />
          <QuarantineRecheck v-if="identity.roles.some(r=>['OWNER','ADMIN','WAREHOUSE'].includes(r))" :identity="{userId: identity.userId, roles:identity.roles}" @expired="emit('expired')" />
          <QualityInbox
            v-if="identity.roles.includes('ADMIN')"
            :identity="identity"
            @expired="emit('expired')"
          />
          <p v-if="!nav.length && !identity.roles.includes('ADMIN')">
            当前岗位暂无已接入的业务页面。
          </p>
        </div>
      </section>
      <template v-else
        ><section class="panel">
          <div class="panel-header"><h3 class="panel-title">查询范围</h3></div>
          <div class="panel-body filters">
            <label
              >项目
              <select v-model="pid" class="input" :disabled="loadingP">
                <option value="">请选择授权项目</option>
                <option v-for="p in projects" :key="p.id" :value="p.id">
                  {{ p.name || p.code }}
                </option>
              </select></label
            ><label v-if="selected.warehouse"
              >仓库
              <select v-model="wid" class="input" :disabled="loadingW || !pid">
                <option value="">请选择授权仓库</option>
                <option
                  v-for="w in warehouses"
                  :key="w.warehouseId"
                  :value="w.warehouseId"
                >
                  {{ w.name || w.code }}
                </option>
              </select></label
            >
            <button v-if="projectErr" class="btn" @click="listProjects">
              重新加载项目</button
            ><button v-if="warehouseErr" class="btn" @click="listWarehouses">
              重新加载仓库
            </button>
          </div>
          <p
            v-if="projectErr || warehouseErr"
            class="alert-bar alert-warn"
            role="alert"
          >
            {{ projectErr || warehouseErr }}
          </p>
        </section>
        <DeliveryPrint v-if="selected.key==='printing'&&pid&&wid" :key="pid+wid" :base="scopePath(selected,pid,wid).replace(/\/[^/]+$/,'')" @expired="emit('expired')" />
        <EvidenceDesk v-if="selected.key==='evidence'&&pid" :key="pid" :pid="pid" :identity="{userId:identity.userId,roles:identity.roles}" @expired="emit('expired')" />
        <FinanceDesk
          v-if="selected.key === 'finance' && pid"
          :key="pid"
          :pid="pid"
          :identity="{ roles: identity.roles, userId: identity.userId }"
          @expired="emit('expired')"
        /><ProjectLedger
          v-if="selected.key === 'ledger' && pid"
          :key="pid"
          :pid="pid"
          @expired="emit('expired')"
        />
        <ReverseWorkspace
          v-if="['signed', 'reject'].includes(selected.key) && pid && wid"
          :key="pid + wid + selected.key"
          :section="selected.key === 'signed' ? 'signed' : 'reject'"
          :base="scopePath(selected, pid, wid).replace(/\/[^/]+$/, '')"
          :identity="{ userId: identity.userId, roles: identity.roles }"
          @expired="emit('expired')"
        />
        <section
          v-if="
            !['signed', 'reject', 'finance', 'ledger', 'evidence', 'printing'].includes(selected.key)
          "
          class="panel"
        >
          <div class="panel-header">
            <h3 class="panel-title">{{ selected.title }} · 记录</h3>
            <button
              v-if="canCreate"
              class="btn btn-primary"
              @click="
                composing = true;
                detailPath = '';
              "
            >
              新建草稿</button
            ><button
              v-if="
                selected.key === 'arrival' &&
                pid &&
                wid &&
                identity.roles.includes('WAREHOUSE')
              "
              class="btn btn-primary"
              @click="arrivalPanel = 'new'"
            >
              登记实际到货
            </button>
            <button
              class="btn btn-xs"
              @click="loadRows()"
              :disabled="busy || !pid || (selected.warehouse && !wid)"
            >
              刷新
            </button>
          </div>
          <p class="empty-content" v-if="!pid || (selected.warehouse && !wid)">
            选择查询范围后显示记录。
          </p>
          <p v-else-if="busy" class="empty-content">正在读取业务记录…</p>
          <p v-else-if="rowsErr" class="alert-bar alert-warn" role="alert">
            {{ rowsErr }}
          </p>
          <template v-else
            ><div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th v-for="c in selected.columns" :key="c[0]">
                      {{ c[1] }}
                    </th>
                    <th
                      v-if="['purchase', 'sales', 'arrival'].includes(pageKey)"
                    >
                      单据明细
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in rows" :key="r.id">
                    <td
                      v-for="c in selected.columns"
                      :key="c[0]"
                      class="word-break"
                    >
                      {{ cell(r, c) }}
                    </td>
                    <td
                      v-if="['purchase', 'sales', 'arrival'].includes(pageKey)"
                    >
                      <button
                        class="btn btn-xs"
                        @click="
                          selected.key === 'arrival'
                            ? (arrivalPanel = r.id)
                            : (detailPath =
                                scopePath(selected, pid) + '/' + r.id)
                        "
                      >
                        查看明细
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="!rows.length" class="empty-content">当前范围没有记录。</p>
            <div class="panel-body filters">
              <small>共 {{ total }} 条，第 {{ index + 1 }} 页</small
              ><button
                class="btn btn-xs"
                :disabled="!index"
                @click="loadRows(index - 1)"
              >
                上一页</button
              ><button
                class="btn btn-xs"
                :disabled="!cursors[index + 1]"
                @click="loadRows(index + 1)"
              >
                下一页
              </button>
            </div></template
          >
        </section>
        <DispositionWork
          v-if="selected.key === 'arrival' && pid && wid"
          :key="pid + wid"
          :base="scopePath(selected, pid, wid).replace(/\/receipts$/, '')"
          :identity="identity"
          @expired="emit('expired')"
        />
        <FlowBoard
          v-if="
            wid && ['stock', 'dispatch', 'signature'].includes(selected.key)
          "
          :key="pid + wid + selected.key"
          :base="scopePath(selected, pid, wid).replace(/\/[^/]+$/, '')"
          :identity="{ userId: identity.userId, roles: identity.roles }"
          :allowed="
            selected.key === 'stock'
              ? ['post-stock']
              : selected.key === 'dispatch'
                ? ['hold-source', 'hold-review', 'dispatch-source']
                : ['signature-source', 'signature-review']
          "
          @expired="emit('expired')"
          @changed="loadRows()"
        />
        <SupplierReceiptPerformance
          v-if="selected.key === 'arrival' && pid && wid && identity.roles.some(r => ['OWNER','PURCHASER','FINANCE'].includes(r))"
          :key="pid + wid"
          :base="scopePath(selected, pid, wid).replace(/\/receipts$/, '')"
          @expired="emit('expired')"
          @receipt="arrivalPanel = $event"
        />
        <Arrival
          v-if="arrivalPanel && selected.key === 'arrival' && wid"
          :key="pid + wid + arrivalPanel"
          :base="scopePath(selected, pid, wid).replace(/\/receipts$/, '')"
          :identity="identity"
          :target-id="arrivalPanel === 'new' ? '' : arrivalPanel"
          @changed="loadRows()"
          @expired="emit('expired')"
          @close="arrivalPanel = ''"
        />
        <OrderComposer
          v-if="composing && canCreate"
          :key="pid + pageKey"
          :project-id="pid"
          :user-id="identity.userId"
          :mode="pageKey === 'sales' ? 'sales' : 'purchase'"
          @expired="emit('expired')"
          @close="composing = false"
          @created="onCreated"
        />
        <OrderDetail
          :mode="pageKey"
          v-if="detailPath"
          :key="detailPath"
          :path="detailPath"
          :identity="identity"
          @expired="emit('expired')"
          @close="detailPath = ''"
          @changed="loadRows()"
        />
        <p class="bottom-note">
          只接已核验的业务接口；未接入的动作不开放。不收款、不开票。
        </p></template
      >
    </main>
  </div>
</template>
