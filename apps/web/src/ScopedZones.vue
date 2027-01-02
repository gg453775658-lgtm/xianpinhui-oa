<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import { api } from "./api.js";
import { friendly } from "./ScopedCommand";
import { blankCap, type Cap } from "./draft-client";
import { pageOptions, type Pick } from "./order-entry";
import MediaIntake from "./MediaIntake.vue";
import DraftComposer from "./DraftComposer.vue";
import PriceDesk from "./PriceDesk.vue";
const p = defineProps<{ projects: Pick[]; uid: string }>(),
  emit = defineEmits<{ expired: [] }>();
const pid = ref(""),
  wid = ref(""),
  warehouses = ref<(Pick & { warehouseId?: string })[]>([]),
  caps = ref<Cap>(blankCap()),
  mode = ref(""),
  err = ref(""),
  loading = ref(false),
  checked = ref(false);
let projectRequest: AbortController | undefined,
  capRequest: AbortController | undefined;
function clear() {
  caps.value = blankCap();
  mode.value = "";
  checked.value = false;
  err.value = "";
}
watch(pid, async (v) => {
  projectRequest?.abort();
  capRequest?.abort();
  const a = new AbortController();
  projectRequest = a;
  wid.value = "";
  clear();
  warehouses.value = [];
  loading.value = false;
  if (!v) return;
  try {
    warehouses.value = await pageOptions(
      "/api/v1/core/master/projects/" + v + "/warehouses",
      api,
      a.signal,
    );
  } catch (e) {
    if (!a.signal.aborted) fail(e);
  }
});
function fail(e: unknown) {
  if ((e as { status?: number }).status === 401) emit("expired");
  else err.value = friendly(e);
}
watch(wid, async (v) => {
  capRequest?.abort();
  let a = new AbortController();
  capRequest = a;
  clear();
  loading.value = false;
  if (!v) return;
  loading.value = true;
  try {
    const data = await api(
      "/api/v1/delivery/projects/" +
        pid.value +
        "/capabilities?warehouseId=" +
        encodeURIComponent(v),
      { signal: a.signal },
    );
    if (a.signal.aborted) return;
    if (
      !["proxyDraft", "textDraft", "managePrices", "manageAliases"].every(
        (k) => typeof data[k] === "boolean",
      ) ||
      typeof data.imageIntake !== 'boolean' || (data.fileImport!==undefined&&typeof data.fileImport !== 'boolean') ||
      data.cloudIntake !== false
    )
      throw Error("能力清单版本不匹配，未启用模块。");
    caps.value = {...data,fileImport:data.fileImport===true};
    checked.value = true;
  } catch (e) {
    if (!a.signal.aborted) fail(e);
  } finally {
    if (!a.signal.aborted) loading.value = false;
  }
});
onUnmounted(() => {
  projectRequest?.abort();
  capRequest?.abort();
});
</script>
<template>
  <section class="panel">
    <div class="panel-header"><h3 class="panel-title">分区工作入口</h3></div>
    <div class="panel-body fields">
      <p>选择工作范围后，只显示服务端已启用且本人获权的功能。</p>
      <div class="filters">
        <label
          >工作项目<select class="input" v-model="pid">
            <option value="">请选择项目</option>
            <option v-for="p in projects" :key="p.id" :value="p.id">
              {{ p.name || p.code }}
            </option>
          </select></label
        ><label
          >工作仓库<select class="input" v-model="wid" :disabled="!pid">
            <option value="">请选择仓库</option>
            <option
              v-for="w in warehouses"
              :key="w.warehouseId || w.id"
              :value="w.warehouseId || w.id"
            >
              {{ w.name || w.code }}
            </option>
          </select></label
        >
      </div>
      <p v-if="loading">正在核验当前范围…</p>
      <p v-if="err" class="alert-bar alert-warn" role="alert">{{ err }}</p>
      <p
        v-if="
          checked && !caps.managePrices && !caps.proxyDraft && !caps.textDraft
        "
      >
        此岗位和范围没有可用的配送或智能任务。
      </p>
      <div class="filters">
        <button class="btn" v-if="caps.managePrices" @click="mode = 'price'">
          配送中心 · 价格审批</button
        ><button class="btn" v-if="caps.proxyDraft" @click="mode = 'proxy'">
          配送中心 · 代客录单</button
        ><button class="btn" v-if="caps.textDraft" @click="mode = 'text'">
          智能工具 · 文字录单
        </button>
      </div>
      <div class="filters"><button class="btn" v-if="caps.fileImport" @click="mode='file'">配送中心 · CSV 录单</button><button class="btn" v-if="caps.imageIntake" @click="mode='image'">智能工具 · 图片录单</button></div>
      <MediaIntake v-if="mode==='file'&&caps.fileImport||mode==='image'&&caps.imageIntake" :key="pid+wid+mode" :pid="pid" :wid="wid" :uid="uid" :image="mode==='image'" @expired="emit('expired')" />
      <PriceDesk
        v-if="mode === 'price' && caps.managePrices"
        :key="pid + wid"
        :pid="pid"
        :uid="uid"
        @expired="emit('expired')"
      /><DraftComposer
        v-if="
          (mode === 'proxy' && caps.proxyDraft) ||
          (mode === 'text' && caps.textDraft)
        "
        :key="pid + wid + mode"
        :pid="pid"
        :wid="wid"
        :uid="uid"
        :smart="mode === 'text'"
        @expired="emit('expired')"
      />
    </div>
  </section>
</template>
