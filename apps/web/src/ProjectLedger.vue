<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import { api, decimal } from "./api.js";
import { scopes } from "./finance-source";
import { friendly } from "./ScopedCommand";
const props = defineProps<{ pid: string }>(),
  emit = defineEmits<{ expired: [] }>();
const from = ref(""),
  to = ref(""),
  busy = ref(false),
  error = ref(""),
  row = ref(null),
  ab = new AbortController();
const metrics = {
  originalRevenueCents: "原始收入",
  netRevenueCents: "净收入",
  costCents: "结转成本",
  grossProfitCents: "毛利",
  netRegisteredReceiptsCents: "登记净收款",
  netRegisteredPaymentsCents: "登记净付款",
};
const n = (v: unknown) =>
  /^[-]?\d+$/.test(String(v)) ? decimal(v, 2) + " 元" : "未提供";
async function query() {
  if (busy.value) return;
  error.value = "";
  row.value = null;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(from.value) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(to.value) ||
    from.value >= to.value
  ) {
    error.value = "填写实际查询起日与不含当日的截止日期。";
    return;
  }
  const requestFrom = from.value, requestTo = to.value;
  busy.value = true;
  try {
    const d = await api(
      scopes(props.pid).ledger +
        "?from=" +
        encodeURIComponent(requestFrom) +
        "&toExclusive=" +
        encodeURIComponent(requestTo),
      { signal: ab.signal },
    );
    if (ab.signal.aborted || from.value!==requestFrom || to.value!==requestTo) return;
    if (
      d.projectId !== props.pid ||
      !d.period || d.period.from!==requestFrom || d.period.toExclusive!==requestTo ||
      !d.current ||
      !d.currentBalancesNotHistoricalAsOf ||
      !d.registeredCashNotBankBalance
    )
      throw Error("未取得可核实的项目账口径。");
    row.value = d;
  } catch (e) {
    if (!ab.signal.aborted) {
      if ((e as { status?: number }).status === 401) emit("expired");
      else error.value = friendly(e);
    }
  } finally {
    if (!ab.signal.aborted) busy.value = false;
  }
}
onUnmounted(() => ab.abort());
</script>
<template>
  <section class="panel accent">
    <div class="panel-header">
      <h3 class="panel-title">项目独立账册 · 期间与当前余额分开</h3>
    </div>
    <div class="panel-body fields">
      <p>
        期间收入、成本及借贷分录按记账日期；“当前”不是在历史日期重放的银行余额。
      </p>
      <div class="filters">
        <label
          >记账起日<input
            type="date"
            class="input"
            :disabled="busy"
            v-model="from"
            @input="row = null" /></label
        ><label
          >截止日（不含）<input
            type="date"
            class="input"
            :disabled="busy"
            v-model="to"
            @input="row = null" /></label
        ><button class="btn" @click="query" :disabled="busy">读取项目账</button>
      </div>
      <p v-if="error" class="alert-bar alert-warn" role="alert">{{ error }}</p>
      <template v-if="row"
        ><p>实际查询期：{{row.period.from}} 至 {{row.period.toExclusive}}（不含截止日）</p><div class="filters">
          <div v-for="(lbl, k) in metrics" :key="k">
            <strong>{{ lbl }}</strong> {{ n(row.period[k]) }}
          </div>
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th>科目</th>
              <th>本期借方</th>
              <th>本期贷方</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in row.period.accounts" :key="a.accountCode">
              <td>{{ a.accountCode }}</td>
              <td>{{ n(a.debitCents) }}</td>
              <td>{{ n(a.creditCents) }}</td>
            </tr>
          </tbody>
        </table>
        <p>
          当前应收未核 {{ n(row.current.receivables.outstanding) }} · 应付未核
          {{ n(row.current.payables.outstanding) }} · 销售发票尚未勾稽
          {{ n(row.current.salesInvoices.unmatched) }} · 采购发票尚未勾稽
          {{ n(row.current.purchaseInvoices.unmatched) }}
        </p></template
      >
    </div>
  </section>
</template>
