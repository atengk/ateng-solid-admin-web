<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useEventListener } from '@atengk/vue';
import { ElButton, ElResult, ElSkeleton } from 'element-plus';
import { ArrowLeft } from '@element-plus/icons-vue';
import { TENANT_ID_STORAGE_KEY } from '@/config/brand';
import { useTenantStore } from '@/stores/tenant';
import { adminTenantManager, DEFAULT_TENANT_ID, resolveContextualErrorMessage } from '@/utils/http';
import {
  getScreenRuntime,
  getScreenSnapshot,
  issueAdminScreenWsTicket,
} from '../api/screenAdmin';
import type { ScreenRuntimeMode, ScreenRuntimeVO } from '../api/types';
import ScreenRuntimeStage from '../components/ScreenRuntimeStage.vue';
import { useScreenLiveStream } from '../composables/useScreenLiveStream';
import {
  computeScreenPollIntervalMs,
  extractErrorCode,
  normalizeScreenSchema,
  resolveScreenUnavailableMessage,
} from '../screenHelper';

/**
 * 管理端大屏零 gridstack 全屏实时运行态视图（脱壳无布局路由 /ext/screen/view/:id）：
 * 支持 published 与 ?mode=draft 预览模式，首帧批量快照秒开并自动协商 WS 或可见性降级轮询；
 * 超管切换工作租户时立即关闭 WS 并回跳管理列表。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ExtScreenViewer' });

const route = useRoute();
const router = useRouter();
const tenantStore = useTenantStore();
const liveStream = useScreenLiveStream();

const loading = ref<boolean>(true);
const runtimeInfo = ref<ScreenRuntimeVO | null>(null);
const fatalErrorMessage = ref<string>('');

const screenId = computed<string>(() => String(route.params.id ?? '').trim());
const runtimeMode = computed<ScreenRuntimeMode>(() =>
  route.query.mode === 'draft' ? 'draft' : 'published',
);

const normalizedSchema = computed(() =>
  normalizeScreenSchema(runtimeInfo.value?.schema),
);

const isUnavailable = computed(
  () =>
    Boolean(fatalErrorMessage.value) || liveStream.connectionState.value === 'unavailable',
);

const unavailableDescription = computed(
  () =>
    liveStream.unavailableMessage.value ||
    fatalErrorMessage.value ||
    '当前大屏已下线或暂不可访问',
);

async function loadAndConnect(): Promise<void> {
  if (!screenId.value) {
    fatalErrorMessage.value = '缺少有效的大屏主键参数';
    loading.value = false;
    return;
  }
  loading.value = true;
  fatalErrorMessage.value = '';
  try {
    const info = await getScreenRuntime(screenId.value, runtimeMode.value);
    runtimeInfo.value = info;
    const cleanSchema = normalizeScreenSchema(info.schema);
    await liveStream.start({
      groupId: info.groupId,
      realtimeEnabled: info.realtimeEnabled,
      wsPath: info.wsPath || '/admin/ext/screen/ws',
      pollIntervalMs: computeScreenPollIntervalMs(cleanSchema),
      fetchSnapshot: () => getScreenSnapshot(screenId.value, runtimeMode.value),
      issueWsTicket: () =>
        issueAdminScreenWsTicket({ screenId: screenId.value, mode: runtimeMode.value }),
      onPublished: () => loadAndConnect(),
    });
  } catch (error) {
    const code = extractErrorCode(error);
    fatalErrorMessage.value = resolveScreenUnavailableMessage(
      code,
      resolveContextualErrorMessage(error, '加载大屏运行态失败'),
    );
  } finally {
    loading.value = false;
  }
}

watch(
  () => tenantStore.activeTenantId,
  (nextTenant, prevTenant) => {
    if (prevTenant && nextTenant !== prevTenant) {
      liveStream.stop();
      void router.replace('/ext/screen');
    }
  },
);

if (typeof window !== 'undefined') {
  useEventListener(window, 'storage', (event: Event) => {
    const storageEvent = event as StorageEvent;
    if (storageEvent.key !== TENANT_ID_STORAGE_KEY) {
      return;
    }
    const nextTenant = storageEvent.newValue?.trim() || DEFAULT_TENANT_ID;
    if (nextTenant !== tenantStore.activeTenantId) {
      adminTenantManager.setTenantId(nextTenant);
    }
  });
}

onMounted(() => {
  void loadAndConnect();
});
</script>

<template>
  <div v-if="loading && !runtimeInfo" class="flex h-screen w-screen items-center justify-center bg-[#070b14] p-8">
    <el-skeleton :rows="6" animated class="max-w-xl" />
  </div>

  <div
    v-else-if="isUnavailable"
    data-testid="screen-share-unavailable-state"
    class="flex h-screen w-screen items-center justify-center bg-[#070b14] p-6 text-white"
  >
    <div class="w-full max-w-md rounded-[var(--solid-radius-lg)] border border-[rgba(148,163,184,0.22)] bg-[rgba(15,23,42,0.86)] p-6 text-center">
      <el-result
        icon="warning"
        title="大屏运行态已停止"
        :sub-title="unavailableDescription"
      >
        <template #extra>
          <el-button type="primary" @click="router.push('/ext/screen')">返回大屏管理</el-button>
        </template>
      </el-result>
    </div>
  </div>

  <ScreenRuntimeStage
    v-else-if="runtimeInfo"
    :screen-name="runtimeInfo.screenName"
    :schema="normalizedSchema"
    :metrics-map="liveStream.metricsByWidgetKey.value"
    :connection-state="liveStream.connectionState.value"
    :last-updated-at="liveStream.lastUpdatedAt.value"
    :snapshot-loading="!liveStream.snapshotLoaded.value"
    :mode-badge="runtimeMode === 'draft' ? '草稿实时预览' : '运行态'"
    @refresh="liveStream.refreshSnapshot"
  >
    <template #actions>
      <el-button size="small" plain :icon="ArrowLeft" @click="router.push('/ext/screen')">
        返回
      </el-button>
    </template>
  </ScreenRuntimeStage>
</template>

<style scoped></style>
