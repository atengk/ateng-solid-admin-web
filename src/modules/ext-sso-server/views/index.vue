<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import SsoClientTab from '../components/SsoClientTab.vue';
import SsoGrantTab from '../components/SsoGrantTab.vue';
import SsoKeyTab from '../components/SsoKeyTab.vue';
import { SSO_SERVER_PERMS } from '../ssoServerHelper';

/**
 * 企业统一身份源单页三 Tab 管理台（`ext/sso-server/index` · 菜单 `61000`）：
 * 按权限自适应渲染「客户端应用」、「授权记录」与仅平台 `61007` 可见的「密钥管理」页签，
 * 采用懒挂载与 1440px 纯 Flex 满高布局。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtSsoServer' });

type SsoServerTabKey = 'clients' | 'grants' | 'keys';

const authStore = useAuthStore();
const tenantStore = useTenantStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canViewList = computed<boolean>(() => authStore.hasPermission(SSO_SERVER_PERMS.LIST));
const isPlatformView = computed<boolean>(
  () => tenantStore.activeTenantId === '0' && !tenantStore.isObservingTenant,
);
const canManageSigningKeys = computed<boolean>(
  () => authStore.hasPermission(SSO_SERVER_PERMS.ROTATE_KEY) && isPlatformView.value,
);

const availableTabs = computed<SsoServerTabKey[]>(() => {
  const tabs: SsoServerTabKey[] = [];
  if (canViewList.value) {
    tabs.push('clients', 'grants');
  }
  if (canManageSigningKeys.value) {
    tabs.push('keys');
  }
  return tabs;
});

const activeTab = ref<SsoServerTabKey>('clients');
const visitedTabs = reactive<Set<SsoServerTabKey>>(new Set());

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'clients';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as SsoServerTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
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
});
</script>

<template>
  <section data-testid="sso-server-page" :class="pageContainerClass">
    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无统一身份源管理权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="sso-server-tabs"
      class="sso-server-tabs"
      :class="{ 'sso-server-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canViewList" name="clients" class="sso-server-tab-pane">
        <template #label>
          <span data-testid="sso-server-tab-clients">客户端应用</span>
        </template>
        <SsoClientTab
          v-if="visitedTabs.has('clients')"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewList" name="grants" class="sso-server-tab-pane">
        <template #label>
          <span data-testid="sso-server-tab-grants">授权记录</span>
        </template>
        <SsoGrantTab
          v-if="visitedTabs.has('grants')"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canManageSigningKeys" name="keys" class="sso-server-tab-pane">
        <template #label>
          <span data-testid="sso-server-tab-keys">密钥管理</span>
        </template>
        <SsoKeyTab v-if="visitedTabs.has('keys')" :stacked="isStacked" />
      </el-tab-pane>
    </el-tabs>
  </section>
</template>

<style scoped>
.sso-server-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.sso-server-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.sso-server-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.sso-server-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.sso-server-tabs--stacked,
.sso-server-tabs--stacked :deep(.el-tabs__content),
.sso-server-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
