<script setup lang="ts">
import { computed, ref } from "vue";
import exampleImage from "./sb2-example.png";

type Row = {
  id: number;
  raw: string;
  text: string;
  region: [number, number, number, number] | null;
  source: "LOCAL_TESSERACT_ENG" | "HUMAN_TRANSCRIPTION";
  discard: boolean;
  reason: string;
  reviewed: boolean;
};
const rows = ref<Row[]>([]);
const channel = ref<"manual" | "sample">("manual");
const active = ref<number | null>(null);
const nextId = ref(1);
const isReady = computed(() =>
  rows.value.length > 0 &&
  rows.value.some((r) => !r.discard && r.text.trim() !== "") &&
  rows.value.every((r) =>
    r.reviewed && (r.discard ? r.reason.trim() !== "" : r.text.trim() !== ""),
  ),
);
const selected = computed(() => rows.value.find((r) => r.id === active.value));
const outline = computed(() => {
  if (!selected.value?.region) return {};
  const [x, y, w, h] = selected.value.region;
  return {
    left: (x / 670) * 100 + "%",
    top: (y / 136) * 100 + "%",
    width: (w / 670) * 100 + "%",
    height: (h / 136) * 100 + "%",
  };
});

function reset() {
  rows.value = [];
  nextId.value = 1;
  active.value = null;
  channel.value = "manual";
}
function historicalExample() {
  reset();
  channel.value = "sample";
  rows.value = [
    {
      id: nextId.value++,
      raw: "[EXAMPLE / SYNTHETIC]",
      text: "[EXAMPLE / SYNTHETIC]",
      region: [17, 12, 260, 20],
      source: "LOCAL_TESSERACT_ENG",
      discard: false, reason: "", reviewed: false,
    },
    {
      id: nextId.value++,
      raw: "RICE 12 BOX",
      text: "RICE 12 BOX",
      region: [19, 61, 285, 35],
      source: "LOCAL_TESSERACT_ENG",
      discard: false, reason: "", reviewed: false,
    },
  ];
  active.value = rows.value[0].id;
}
function appendManual() {
  if (rows.value.length >= 50) return;
  const id = nextId.value++;
  rows.value.push({
    id, raw: "", text: "", region: null, source: "HUMAN_TRANSCRIPTION",
    discard: false, reason: "", reviewed: false,
  });
  active.value = id;
}
</script>

<template>
  <section class="image-intake-preview">
    <header>
      <h2>AI 录单工作台 · 原始材料逐行核对 [示例]</h2>
      <p class="preview-note">
        仅本地演示：不上传图片、不调用正式 API、不建立任务/订单、未过账。
      </p>
      <p class="preview-note">
        此网页示例未接入中文或手写 OCR 工作进程，默认手工代录。英文选项载入已实跑的历史样例，不表示浏览器在运行 OCR。
      </p>
      <div class="controls">
        <button type="button" @click="historicalExample">查看英文 OCR 历史样例</button>
        <button type="button" @click="reset">清空 / 人工代录</button>
        <button type="button" :disabled="rows.length >= 50" @click="appendManual">新增人工候选行</button>
      </div>
    </header>
    <div class="review-split">
      <div class="review-panel">
        <h3>原始材料定位 [示例]</h3>
        <p>当前通道：{{ channel === "sample" ? "本地 Tesseract 英文历史样例" : "人工代录（无 OCR）" }}</p>
        <div class="preview-image">
          <img :src="exampleImage" alt="纯合成示例印刷单：RICE 12 BOX；不含真实订单" width="670" height="136" />
          <span v-if="selected?.region" class="region-outline" :style="outline" aria-hidden="true"></span>
        </div>
        <p v-if="selected?.region">原图位置：{{ selected.region.join(", ") }}</p>
        <p v-else>手工新增行暂无原图定位，请对照上方完整原图。</p>
      </div>
      <div class="review-panel">
        <h3>候选行 / 人工核对</h3>
        <p>这不是商品匹配、数量单位或报价确认，不产生金额。</p>
        <p v-if="rows.length === 0">无自动候选。可新增手工行。</p>
        <article v-for="row in rows" :key="row.id" class="candidate-row">
          <button type="button" class="source-link" @click="active = row.id">
            定位第 {{ row.id }} 行 · {{ row.source === "LOCAL_TESSERACT_ENG" ? "英文历史证据" : "人工转录" }}
          </button>
          <p>原值：{{ row.raw || "无自动识别值" }}</p>
          <label>
            核对文字
            <textarea v-model="row.text" rows="2" maxlength="512"
              :disabled="row.discard" @input="row.reviewed = false"></textarea>
          </label>
          <label class="check-line">
            <input v-model="row.discard" type="checkbox" @change="row.reviewed = false" />
            非订单行，标记剔除
          </label>
          <label v-if="row.discard">
            剔除原因
            <input v-model="row.reason" maxlength="200" @input="row.reviewed = false" />
          </label>
          <label class="check-line">
            <input v-model="row.reviewed" type="checkbox"
              :disabled="row.discard ? !row.reason.trim() : !row.text.trim()" />
            此行仅完成本地示例核对
          </label>
        </article>
      </div>
    </div>
    <p role="status" class="preview-note">
      {{ rows.filter((r) => r.reviewed).length }}/{{ rows.length }} 行已标记核对；
      {{ isReady ? "本地示例已核对，未生成业务草稿，待正式来源契约" : "仍需人工确认，不进订单池" }}。
    </p>
  </section>
</template>

<style scoped>
.image-intake-preview {
  color: var(--color-text-primary, #172c3e);
  background: var(--color-bg-surface, #fff);
  padding: 16px;
}
h2, h3 { color: var(--color-brand-800, #173d5b); margin: 0 0 8px; }
.preview-note {
  padding: 8px;
  border: 1px solid var(--color-warn-border, #e5b859);
  color: var(--color-warn-text, #854e15);
  background: var(--color-warn-bg, #fffaee);
}
.controls { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
button {
  padding: 6px 10px;
  cursor: pointer;
  color: var(--color-brand-800, #173d5b);
  border: 1px solid var(--color-border-strong, #b1c4d1);
  border-radius: var(--radius-xs, 3px);
  background: var(--color-bg-surface, #fff);
}
button:disabled { cursor: not-allowed; opacity: 0.5; }
.review-split { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 2.05fr); gap: 14px; }
.review-panel { min-width: 0; padding: 12px; border: 1px solid var(--color-border-strong, #b1c4d1); }
.preview-image { position: relative; width: 100%; }
.preview-image img { display: block; width: 100%; height: auto; }
.region-outline {
  position: absolute; border: 2px solid var(--color-danger-border, #bf311d);
  box-sizing: border-box; pointer-events: none;
}
.candidate-row {
  border: 1px solid var(--color-border-default, #dfe5e9);
  padding: 8px; margin-bottom: 8px; overflow-wrap: anywhere;
}
.candidate-row label:not(.check-line) { display: block; margin: 6px 0; }
.candidate-row label:not(.check-line) input, textarea { display: block; box-sizing: border-box; width: 100%; }
.check-line { display: block; margin: 6px 0; }
@media(max-width:1180px) { .review-split { grid-template-columns: 1fr; } }
</style>
