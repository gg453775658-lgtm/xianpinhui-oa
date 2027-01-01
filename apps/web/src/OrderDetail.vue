<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { api, decimal, messageFor } from "./api.js";
const props = defineProps({
    mode: { type: String, required: true },
    path: { type: String, required: true },
    identity: { type: Object, required: true },
  }),
  emit = defineEmits(["expired", "close", "changed"]);
const data = ref(null),
  error = ref(""),
  busy = ref(false),
  pending = ref(null),
  ack = ref("");
let alive = true;
const purchase = computed(() => props.mode === "purchase"),
  kind = computed(() => (purchase.value ? "采购单" : "销售单"));
const action = computed(() => {
  const d = data.value,
    me = props.identity;
  if (!d?.makerId) return "";
  if (
    d.status === "DRAFT" &&
    d.makerId === me.userId &&
    me.roles.includes(purchase.value ? "PURCHASER" : "SALESPERSON")
  )
    return "submit";
  if (
    d.status === "SUBMITTED" &&
    d.makerId !== me.userId &&
    me.roles.includes("OWNER")
  )
    return "approve";
  return "";
});
async function load() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const d = await api(props.path);
    if (!d.id || !Array.isArray(d.lines) || !d.headerVersion)
      throw Error("Invalid detail");
    if (alive) {
      data.value = d;
      if (pending.value && pending.value.version !== d.headerVersion)
        pending.value = null;
    }
  } catch (e) {
    if (alive) {
      data.value = null;
      if (e.status === 401) emit("expired");
      else error.value = messageFor(e);
    }
  } finally {
    if (alive) busy.value = false;
  }
}
async function send() {
  if (!action.value || busy.value || !data.value) return;
  const d = data.value,
    op = action.value;
  const intent = pending.value ?? {
    op,
    version: d.headerVersion,
    key: crypto.randomUUID(),
  };
  if (intent.op !== op || intent.version !== d.headerVersion) return;
  pending.value = intent;
  busy.value = true;
  error.value = "";
  try {
    const r = await api(props.path + "/" + op, {
      method: "POST",
      key: intent.key,
      body: { expectedVersion: intent.version },
    });
    if (
      r.id !== d.id ||
      r.status !== (op === "approve" ? "APPROVED" : "SUBMITTED")
    )
      throw Error("Invalid receipt");
    if (alive) {
      pending.value = null;
      ack.value =
        op === "approve"
          ? purchase.value
            ? "已独立批准采购单。不代表验收或入库。"
            : "已独立批准销售单。不代表预占、发运或应收。"
          : "已提交" + kind.value + "，待独立审批。";
      emit("changed");
    }
  } catch (e) {
    if (alive) {
      if (e.status === 401) emit("expired");
      else
        error.value =
          "未取得成功回执。" + messageFor(e) + " 请查询最新状态后再决定。";
    }
  } finally {
    if (alive) busy.value = false;
  }
  if (alive && !error.value) await load();
}
onMounted(load);
onUnmounted(() => {
  alive = false;
});
</script>
<template>
  <section class="panel accent" :aria-label="kind + '详情'">
    <div class="panel-header">
      <h3 class="panel-title">{{ kind }}明细</h3>
      <button class="btn btn-xs" @click="emit('close')" :disabled="busy">
        关闭明细
      </button>
    </div>
    <div class="panel-body">
      <p v-if="busy" aria-live="polite">正在处理…</p>
      <p v-if="ack" role="status">{{ ack }}</p>
      <p v-if="error" class="alert-bar alert-warn" role="alert">{{ error }}</p>
      <template v-if="data"
        ><p class="word-break">
          <strong>{{ data.docNo }}</strong> · 版本 {{ data.headerVersion }}
        </p>
        <p>
          {{ purchase ? "供应商" : "客户" }}
          {{ purchase ? data.supplierName : data.customerName }} · 仓库
          {{ data.warehouseName }} · 计划到货 {{ data.plannedDeliveryDate }}
        </p>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>商品</th>
                <th>数量 / 单位</th>
                <th v-if="purchase">预计厂家</th>
                <th>行含税金额</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="line in data.lines" :key="line.lineId">
                <td>{{ line.skuName }}</td>
                <td>{{ decimal(line.qtyE3, 3) }} {{ line.unitName }}</td>
                <td v-if="purchase">
                  {{ line.expectedManufacturerName || "—" }}
                </td>
                <td>
                  {{
                    line.grossCents == null
                      ? "—"
                      : decimal(line.grossCents, 2) + " 元"
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>本操作只改变{{ kind }}审批状态，不收发货、记账或付款。</p>
        <button
          class="btn btn-primary"
          v-if="action"
          :disabled="busy || !!error"
          @click="send"
        >
          {{ action === "submit" ? "确认提交" + kind : "核对后独立批准" }}
        </button></template
      ><button class="btn" v-if="error" @click="load" :disabled="busy">
        查询最新状态
      </button>
    </div>
  </section>
</template>
