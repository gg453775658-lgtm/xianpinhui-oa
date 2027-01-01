<script setup>
import { ref } from "vue";
import { api, messageFor } from "./api.js";
const emit = defineEmits(["authenticated"]);
const props = defineProps({ notice: String });
const org = ref(""),
  login = ref(""),
  password = ref(""),
  error = ref(""),
  busy = ref(false);
async function submit() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await api("/api/v1/auth/web/login", {
      method: "POST",
      body: {
        orgCode: org.value.trim(),
        login: login.value.trim(),
        password: password.value,
      },
    });
    password.value = "";
    emit("authenticated");
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="workspace login-shell">
    <div v-if="notice" class="alert-bar alert-warn" role="status">
      {{ notice }}
    </div>
    <div class="grid-2">
      <section class="panel accent">
        <div class="panel-header">
          <h2 class="panel-title">员工登录</h2>
          <span class="badge badge-info">核心 OA</span>
        </div>
        <form class="panel-body fields" @submit.prevent="submit">
          <p class="field-hint">
            请使用隔离环境签发的示例账号，不要填写真实员工口令。
          </p>
          <label class="field"
            >组织编码<input
              v-model="org"
              class="input mono"
              required
              maxlength="64"
              autocomplete="off"
              :disabled="busy"
          /></label>
          <label class="field"
            >内部员工账号<input
              v-model="login"
              class="input mono"
              required
              maxlength="64"
              autocomplete="off"
              :disabled="busy"
          /></label>
          <label class="field"
            >员工口令<input
              v-model="password"
              class="input"
              type="password"
              required
              maxlength="256"
              autocomplete="off"
              :disabled="busy"
          /></label>
          <p v-if="error" class="alert-bar alert-danger" role="alert">
            {{ error }}
          </p>
          <button class="btn btn-primary" :disabled="busy">
            {{ busy ? "正在核验员工身份…" : "登录工作台" }}
          </button>
        </form>
      </section>
      <aside class="panel">
        <div class="panel-header">
          <h2 class="panel-title">内部员工认证</h2>
        </div>
        <div class="panel-body fields">
          <strong>广西鲜品荟供应链服务有限公司</strong>
          <p>
            工作台按当前员工获授权的项目、仓库及岗位显示。不提供公开注册，也不能在前台自行切换角色。
          </p>
          <p class="text-muted">
            本环境仅供开发验收；不会发起真实付款或税务开票。
          </p>
        </div>
      </aside>
    </div>
  </main>
</template>
