<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  getOpenAppPage,
  getOpenPlatformScopes,
  getOpenWebhookEventTypes,
  type OpenAppVO,
  type OpenPlatformScopeDefinition,
  type OpenWebhookEventDefinition,
} from '../api/openPlatform';
import OpenAppTab from '../components/OpenAppTab.vue';
import OpenCallLogTab from '../components/OpenCallLogTab.vue';
import OpenWebhookLogTab from '../components/OpenWebhookLogTab.vue';
import OpenWebhookTab from '../components/OpenWebhookTab.vue';
import { OPEN_PLATFORM_PERMS } from '../openPlatformHelper';

/**
 * 对外开放平台与出站 Webhook 单页四 Tab 控制台（ext/open-platform/index · 菜单 55000）：
 * 统一承载开放应用、Webhook 订阅、API 调用日志与 Webhook 投递日志四大治理域，
 * 支持按权限自适应默认页签、按需懒挂载页签以及 1440px 纯 Flex 满高布局。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ExtOpenPlatform' });

type OpenPlatformTabKey = 'apps' | 'webhooks' | 'call-logs' | 'webhook-logs';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canViewList = computed<boolean>(() => authStore.hasPermission(OPEN_PLATFORM_PERMS.LIST));
const canViewLogs = computed<boolean>(() => authStore.hasPermission(OPEN_PLATFORM_PERMS.LOG));

const availableTabs = computed<OpenPlatformTabKey[]>(() => {
  const tabs: OpenPlatformTabKey[] = [];
  if (canViewList.value) {
    tabs.push('apps', 'webhooks');
  }
  if (canViewLogs.value) {
    tabs.push('call-logs', 'webhook-logs');
  }
  return tabs;
});

const activeTab = ref<OpenPlatformTabKey>('apps');
const visitedTabs = reactive<Set<OpenPlatformTabKey>>(new Set());

const scopes = ref<OpenPlatformScopeDefinition[]>([]);
const scopesLoading = ref<boolean>(false);
const eventTypes = ref<OpenWebhookEventDefinition[]>([]);
const eventTypesLoading = ref<boolean>(false);
const appOptions = ref<OpenAppVO[]>([]);

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'apps';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as OpenPlatformTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function loadAppOptions(): Promise<void> {
  if (!canViewList.value) {
    appOptions.value = [];
    return;
  }
  try {
    const page = await getOpenAppPage({ current: 1, size: 100 });
    appOptions.value = page.records;
  } catch {
    appOptions.value = [];
  }
}

async function loadMetadataAndApps(): Promise<void> {
  if (!canViewList.value) {
    return;
  }
  scopesLoading.value = true;
  eventTypesLoading.value = true;
  const [scopeResult, eventResult] = await Promise.allSettled([
    getOpenPlatformScopes(),
    getOpenWebhookEventTypes(),
    loadAppOptions(),
  ]);
  if (scopeResult.status === 'fulfilled') {
    scopes.value = scopeResult.value;
  }
  if (eventResult.status === 'fulfilled') {
    eventTypes.value = eventResult.value;
  }
  scopesLoading.value = false;
  eventTypesLoading.value = false;
}

watch(
  availableTabs,
  () => {
    syncActiveTabWithPermissions();
  },
  { immediate: true },
);

onMounted(() => {
  syncActiveTabWithPermissions();
  void loadMetadataAndApps();
});
</script>

<template>
  <section data-testid="open-platform-page" :class="pageContainerClass">
    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无开放平台查询或日志权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="open-platform-tabs"
      class="open-platform-tabs"
      :class="{ 'open-platform-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canViewList" name="apps" class="open-platform-tab-pane">
        <template #label>
          <span data-testid="open-platform-tab-apps">开放应用</span>
        </template>
        <OpenAppTab
          v-if="visitedTabs.has('apps')"
          :scopes="scopes"
          :scopes-loading="scopesLoading"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @apps-changed="loadAppOptions"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewList" name="webhooks" class="open-platform-tab-pane">
        <template #label>
          <span data-testid="open-platform-tab-webhooks">Webhook 订阅</span>
        </template>
        <OpenWebhookTab
          v-if="visitedTabs.has('webhooks')"
          :event-types="eventTypes"
          :event-types-loading="eventTypesLoading"
          :app-options="appOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewLogs" name="call-logs" class="open-platform-tab-pane">
        <template #label>
          <span data-testid="open-platform-tab-call-logs">API 调用日志</span>
        </template>
        <OpenCallLogTab
          v-if="visitedTabs.has('call-logs')"
          :app-options="appOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewLogs" name="webhook-logs" class="open-platform-tab-pane">
        <template #label>
          <span data-testid="open-platform-tab-webhook-logs">Webhook 投递日志</span>
        </template>
        <OpenWebhookLogTab
          v-if="visitedTabs.has('webhook-logs')"
          :event-types="eventTypes"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>
    </el-tabs>
  </section>
</template>

<style scoped>
.open-platform-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.open-platform-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.open-platform-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.open-platform-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.open-platform-tabs--stacked,
.open-platform-tabs--stacked :deep(.el-tabs__content),
.open-platform-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
