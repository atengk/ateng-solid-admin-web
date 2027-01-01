<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { ElAlert, ElButton, ElIcon, ElSwitch, ElTag } from 'element-plus';
import { Refresh, TopRight } from '@element-plus/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminTenantManager, DEFAULT_TENANT_ID } from '@/utils/http';
import { installSameOriginFetchInterceptor, OPENAPI_SWAGGER_UI_PATH } from '../iframeAuthBridge';

/**
 * 开发期接口文档同源内嵌页面（方案 B1）：
 * 承载同源 Swagger UI iframe，支持跟随当前管理端登录态与工作租户即时注入，或一键退让给原生 Authorize。
 *
 * @author Ateng
 * @since 2026-12-06
 */
defineOptions({ name: 'ExtOpenApiDocs' });

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const followSession = ref<boolean>(true);
const iframeKey = ref<number>(0);
const iframeRef = ref<HTMLIFrameElement | null>(null);
const bridgeError = ref<string>('');

let uninstallBridge: (() => void) | null = null;

const effectiveToken = computed<string>(
  () => adminAuthManager.getToken()?.trim() || authStore.token?.trim() || '',
);

const effectiveTenantId = computed<string>(
  () => tenantStore.activeTenantId?.trim() || adminTenantManager.getTenantId()?.trim() || DEFAULT_TENANT_ID,
);

const tokenReady = computed<boolean>(() => effectiveToken.value.length > 0);

function handleIframeLoad(): void {
  uninstallBridge?.();
  uninstallBridge = null;
  bridgeError.value = '';

  const iframe = iframeRef.value;
  if (!iframe) {
    return;
  }
  try {
    const contentWindow = iframe.contentWindow;
    if (!contentWindow) {
      return;
    }
    // 触发同源权限读取，确保跨域时立即进入 catch 提示
    void contentWindow.location.href;
    uninstallBridge = installSameOriginFetchInterceptor(contentWindow, {
      shouldFollowSession: () => followSession.value,
      getToken: () => adminAuthManager.getToken()?.trim() || authStore.token,
      getTenantId: () =>
        tenantStore.activeTenantId?.trim() || adminTenantManager.getTenantId() || DEFAULT_TENANT_ID,
      baseOrigin: window.location.origin,
    });
  } catch {
    bridgeError.value = '当前文档框架非同源，无法自动注入登录态，请检查 Vite 开发代理或新窗口打开。';
  }
}

function handleReloadIframe(): void {
  iframeKey.value += 1;
}

function handleOpenExternal(): void {
  window.open(OPENAPI_SWAGGER_UI_PATH, '_blank', 'noopener,noreferrer');
}

onBeforeUnmount(() => {
  uninstallBridge?.();
  uninstallBridge = null;
});
</script>

<template>
  <div
    data-testid="ext-openapi-page"
    class="box-border flex h-full min-h-[560px] flex-col overflow-hidden rounded-[var(--solid-radius-lg)] border border-border bg-surface"
  >
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-2"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-semibold text-ink">接口文档（Swagger UI · 同源内嵌）</span>
        <span class="h-3.5 w-px bg-border" aria-hidden="true" />
        <el-tag
          data-testid="openapi-tenant-badge"
          size="small"
          type="info"
          class="font-mono-data"
        >
          X-Tenant-Id: {{ effectiveTenantId }}
        </el-tag>
        <el-tag
          data-testid="openapi-token-badge"
          size="small"
          :type="tokenReady ? 'success' : 'warning'"
        >
          {{ tokenReady ? 'satoken-admin 已就绪' : '未检测到登录令牌' }}
        </el-tag>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-regular">
          <span>跟随当前登录态</span>
          <el-switch
            v-model="followSession"
            data-testid="openapi-follow-session-switch"
            size="small"
          />
        </label>

        <el-button
          data-testid="openapi-refresh-btn"
          size="small"
          text
          bg
          @click="handleReloadIframe"
        >
          <el-icon class="mr-1"><Refresh /></el-icon>
          刷新
        </el-button>

        <el-button
          data-testid="openapi-external-btn"
          size="small"
          type="primary"
          plain
          @click="handleOpenExternal"
        >
          <el-icon class="mr-1"><TopRight /></el-icon>
          新窗口打开
        </el-button>
      </div>
    </div>

    <div v-if="bridgeError" class="shrink-0 px-4 pt-3">
      <el-alert
        type="warning"
        :closable="false"
        :title="bridgeError"
      />
    </div>

    <div class="relative flex-1 overflow-hidden bg-white">
      <iframe
        :key="iframeKey"
        ref="iframeRef"
        data-testid="openapi-iframe"
        title="开发期接口文档"
        :src="OPENAPI_SWAGGER_UI_PATH"
        class="h-full min-h-[480px] w-full border-0 bg-white"
        @load="handleIframeLoad"
      />
    </div>
  </div>
</template>
