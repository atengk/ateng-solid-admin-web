<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ElAlert, ElButton, ElIcon, ElTag } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { mount as mountJobConsole, type EmbedBridgeHandle, type EmbedCapabilities } from '@atengk/job-embed';
import { useAppStore } from '@/stores/app';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager } from '@/utils/http';
import { getExtJobMeta, type ExtJobMetaVO } from '../api/job';

/**
 * 分布式任务调度中心同源嵌入主视图：
 * 1. 调用 GET /admin/ext/job/meta 获取同源控制台入口、认证/租户自定义请求头及本节点 Worker 状态；
 * 2. 通过 @atengk/job-embed 建立严格起源校验的 postMessage 9 消息免登桥接；
 * 3. 实时双向同步宿主明暗主题、品牌主色、登录令牌与多租户观察视角，卸载时完整释放监听与 iframe。
 *
 * @author Ateng
 * @since 2027-01-01
 */
defineOptions({ name: 'ExtJobConsole' });

const appStore = useAppStore();
const authStore = useAuthStore();
const tenantStore = useTenantStore();

const loading = ref<boolean>(true);
const errorMessage = ref<string>('');
const meta = ref<ExtJobMetaVO | null>(null);
const consoleReady = ref<boolean>(false);
const capabilities = ref<EmbedCapabilities | null>(null);
const consoleContainerRef = ref<HTMLDivElement | null>(null);

let bridgeHandle: EmbedBridgeHandle | null = null;
let loadSeq = 0;

/**
 * 从全局设计令牌读取当前生效品牌主色，避免在业务组件内硬编码十六进制色值。
 */
function resolveHostPrimaryColor(): string | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return undefined;
  }
  const color = getComputedStyle(document.documentElement)
    .getPropertyValue('--solid-primary')
    .trim();
  return color || undefined;
}

/**
 * 计算当前应下发给调度控制台的租户域：
 * - 单租户模式或无跨租户权限时严格锁定后端返回的 initialTenantScope；
 * - 平台超管在多租户模式下跟随宿主顶栏当前工作租户视角。
 */
function resolveEffectiveJobTenant(currentMeta: ExtJobMetaVO): string {
  if (!currentMeta.multiTenantEnabled || !currentMeta.canSwitchTenant) {
    return currentMeta.initialTenantScope;
  }
  return tenantStore.activeTenantId?.trim() || currentMeta.initialTenantScope;
}

const activeJobTenantLabel = computed<string>(() => {
  if (!meta.value) {
    return '--';
  }
  const scope = resolveEffectiveJobTenant(meta.value);
  if (!meta.value.multiTenantEnabled) {
    return `${scope}（单租户）`;
  }
  return scope === '0' ? '0（平台域）' : scope;
});

const isEmbeddedMode = computed<boolean>(() => meta.value?.mode === 'embedded');

const modeBadgeText = computed<string>(() => (isEmbeddedMode.value ? '内嵌模式' : '外接服务'));

const workerStatusTagType = computed<'info' | 'success' | 'warning'>(() => {
  if (!meta.value?.workerEnabled && !isEmbeddedMode.value) {
    return 'info';
  }
  return meta.value?.workerRunning ? 'success' : 'warning';
});

const workerStatusText = computed<string>(() => {
  if (!meta.value) {
    return '状态未知';
  }
  if (isEmbeddedMode.value) {
    return meta.value.workerRunning ? '引擎运行中' : '引擎未启动';
  }
  if (!meta.value.workerEnabled) {
    return '仅控制面代理';
  }
  return meta.value.workerRunning ? '执行器在线' : '执行器离线';
});

function destroyBridge(): void {
  if (bridgeHandle) {
    bridgeHandle.destroy();
    bridgeHandle = null;
  }
  consoleReady.value = false;
  capabilities.value = null;
}

function resolveAccessToken(): string | null {
  const token = adminAuthManager.getToken()?.trim() || authStore.token?.trim() || '';
  return token.length > 0 ? token : null;
}

function mountConsole(currentMeta: ExtJobMetaVO): void {
  destroyBridge();
  const container = consoleContainerRef.value;
  if (!container || !currentMeta.upstreamConfigured) {
    return;
  }

  try {
    bridgeHandle = mountJobConsole({
      consoleUrl: currentMeta.consoleUrl,
      container,
      authMode: 'token',
      authHeaderName: currentMeta.authHeaderName,
      authHeaderPrefix: currentMeta.authHeaderPrefix,
      tenantHeaderName: currentMeta.tenantHeaderName,
      tenantId: resolveEffectiveJobTenant(currentMeta),
      theme: appStore.activeTheme === 'dark' ? 'dark' : 'light',
      primaryColor: resolveHostPrimaryColor(),
      density: 'compact',
      sidebar: 'collapsed',
      syncHostQuery: 'jobPath',
      getAccessToken: () => resolveAccessToken(),
      onReady: () => {
        consoleReady.value = true;
      },
      onCapabilities: caps => {
        capabilities.value = caps;
      },
      onAuthRefreshError: () => {
        errorMessage.value = '调度控制台登录态续期失败，请刷新页面或重新登录后重试。';
      },
    });
  } catch (err) {
    errorMessage.value =
      err instanceof Error && err.message.trim()
        ? err.message
        : '调度控制台嵌入挂载失败，请检查代理配置与服务地址。';
  }
}

async function loadMetaAndMount(): Promise<void> {
  const seq = ++loadSeq;
  loading.value = true;
  errorMessage.value = '';
  destroyBridge();

  try {
    const result = await getExtJobMeta();
    if (seq !== loadSeq) {
      return;
    }
    meta.value = result;
    loading.value = false;
    if (result.upstreamConfigured) {
      await nextTick();
      if (seq === loadSeq) {
        mountConsole(result);
      }
    }
  } catch (err) {
    if (seq !== loadSeq) {
      return;
    }
    meta.value = null;
    loading.value = false;
    errorMessage.value =
      err instanceof Error && err.message.trim()
        ? err.message
        : '获取任务调度中心元数据失败，请稍后重试。';
  }
}

watch(
  () => appStore.activeTheme,
  async nextTheme => {
    if (!bridgeHandle) {
      return;
    }
    await nextTick();
    bridgeHandle.setTheme({
      theme: nextTheme === 'dark' ? 'dark' : 'light',
      primaryColor: resolveHostPrimaryColor(),
    });
  },
);

watch(
  () => tenantStore.activeTenantId,
  nextTenantId => {
    if (!bridgeHandle || !meta.value?.multiTenantEnabled || !meta.value.canSwitchTenant) {
      return;
    }
    const normalized = nextTenantId?.trim();
    if (normalized) {
      bridgeHandle.setTenant(normalized);
    }
  },
);

watch(
  () => authStore.token,
  nextToken => {
    const token = nextToken?.trim() || adminAuthManager.getToken()?.trim() || '';
    if (!bridgeHandle || !token) {
      return;
    }
    const tenantScope = meta.value ? resolveEffectiveJobTenant(meta.value) : undefined;
    bridgeHandle.setToken(token, undefined, tenantScope);
  },
);

onMounted(() => {
  void loadMetaAndMount();
});

onBeforeUnmount(() => {
  loadSeq += 1;
  destroyBridge();
});
</script>

<template>
  <div
    data-testid="ext-job-page"
    class="box-border flex h-full min-h-[600px] flex-col overflow-hidden rounded-[var(--solid-radius-lg)] border border-border bg-surface"
  >
    <div
      data-testid="ext-job-toolbar"
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-2"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm font-semibold text-ink">任务调度中心</span>
        <span v-if="meta" class="h-3.5 w-px bg-border" aria-hidden="true" />
        <el-tag
          v-if="meta"
          data-testid="ext-job-mode-badge"
          size="small"
          :type="isEmbeddedMode ? 'primary' : 'info'"
        >
          {{ modeBadgeText }}
        </el-tag>
        <el-tag
          v-if="meta"
          data-testid="ext-job-worker-group-badge"
          size="small"
          type="info"
          class="font-mono-data"
        >
          工作组: {{ meta.workerGroup }}
        </el-tag>
        <el-tag
          v-if="meta"
          data-testid="ext-job-worker-status-badge"
          size="small"
          :type="workerStatusTagType"
        >
          {{ workerStatusText }}
        </el-tag>
        <el-tag
          v-if="meta"
          data-testid="ext-job-tenant-scope-badge"
          size="small"
          type="info"
          class="font-mono-data"
        >
          调度域: {{ activeJobTenantLabel }}
        </el-tag>
        <el-tag
          v-if="meta?.upstreamConfigured"
          data-testid="ext-job-console-status-badge"
          size="small"
          :type="consoleReady ? 'success' : 'info'"
        >
          {{ consoleReady ? '控制台已就绪' : '正在连接控制台' }}
        </el-tag>
        <el-tag
          v-if="capabilities?.logSearch"
          data-testid="ext-job-cap-log-search"
          size="small"
          type="success"
        >
          日志检索
        </el-tag>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <el-button
          data-testid="ext-job-reload-btn"
          size="small"
          text
          bg
          :loading="loading"
          @click="loadMetaAndMount"
        >
          <el-icon class="mr-1"><Refresh /></el-icon>
          重新加载
        </el-button>
      </div>
    </div>

    <div v-if="errorMessage" class="shrink-0 px-4 pt-3">
      <el-alert
        data-testid="ext-job-error"
        type="error"
        :closable="false"
        show-icon
        :title="errorMessage"
      />
    </div>

    <div v-else-if="!loading && meta && !meta.upstreamConfigured" class="shrink-0 px-4 pt-3">
      <el-alert
        data-testid="ext-job-unconfigured"
        type="warning"
        :closable="false"
        show-icon
        title="尚未配置外置任务调度中心服务地址"
        description="请在后端任务调度扩展配置中设置外置服务地址（ext.job.server-urls）后刷新当前页面。"
      />
    </div>

    <div
      v-if="loading"
      data-testid="ext-job-loading"
      class="flex flex-1 items-center justify-center bg-surface text-sm text-ink-secondary"
    >
      正在加载任务调度中心元数据...
    </div>

    <div
      v-show="!loading && !errorMessage && Boolean(meta?.upstreamConfigured)"
      ref="consoleContainerRef"
      data-testid="ext-job-console-container"
      class="relative min-h-[520px] flex-1 overflow-hidden bg-surface"
    />
  </div>
</template>
