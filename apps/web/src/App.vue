<script setup>
import { onMounted, ref } from "vue";
import Login from "./Login.vue";
import Workspace from "./Workspace.vue";
import { api, messageFor } from "./api.js";
import { roles } from "./catalog.js";
const identity = ref(null),
  loading = ref(true),
  notice = ref(""),
  unavailable = ref(false),
  closing = ref(false);
async function refresh() {
  loading.value = true;
  unavailable.value = false;
  try {
    const s = await api("/api/v1/auth/web/me");
    if (!s.userId || !Array.isArray(s.roles)) throw Error("Invalid identity");
    identity.value = s;
    notice.value = "";
  } catch (e) {
    identity.value = null;
    if (e.status !== 401) {
      notice.value = messageFor(e);
      unavailable.value = true;
    }
  } finally {
    loading.value = false;
  }
}
async function logout() {
  if (closing.value) return;
  closing.value = true;
  try {
    await api("/api/v1/auth/web/logout", { method: "POST", body: {} });
    expired("已安全退出工作台。");
  } catch (e) {
    if (e.status === 401) expired("会话已结束。");
    else notice.value = "退出未获确认。请重试退出，不要将设备交给其他人。";
  } finally {
    closing.value = false;
  }
}
function expired(text = "会话已失效，请重新登录。") {
  identity.value = null;
  notice.value = text;
}
onMounted(refresh);
</script>
<template>
  <div class="demo-env-banner">
    <strong>[示例] 隔离开发验收 · 不连接正式数据库、支付或税控</strong
    ><span>广西鲜品荟供应链服务有限公司</span>
  </div>
  <header class="topbar">
    <div class="topbar-title">
      <span class="wordmark">鲜品荟 OA</span>
      <h1>{{ identity ? "内部员工工作台" : "内部员工认证" }}</h1>
    </div>
    <div v-if="identity" class="topbar-meta">
      {{ identity.roles.map((r) => roles[r] || "内部员工").join(" / ") }}
      <button class="btn btn-xs" @click="logout" :disabled="closing">
        退出
      </button>
    </div>
  </header>
  <div v-if="loading" class="workspace" aria-live="polite">正在核验会话…</div>
  <main v-else-if="unavailable" class="workspace">
    <p class="alert-bar alert-warn" role="alert">{{ notice }}</p>
    <button class="btn" @click="refresh">重新连接</button>
  </main>
  <Login
    v-else-if="!identity"
    :notice="notice"
    @authenticated="refresh"
  /><template v-else
    ><p v-if="notice" class="alert-bar alert-warn">{{ notice }}</p>
    <Workspace :key="identity.userId" :identity="identity" @expired="expired"
  /></template>
</template>
