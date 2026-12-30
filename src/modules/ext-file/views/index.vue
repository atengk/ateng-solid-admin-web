<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import ExtFileLedgerTab from '../components/ExtFileLedgerTab.vue';
import ExtFileShareTab from '../components/ExtFileShareTab.vue';
import { FILE_PERMS } from '../fileHelper';

/**
 * 文件与附件管理中心双 Tab 控制台（ext/file/index）：
 * - Tab 1「文件台账」：支持来源筛选（后台台账/个人快传）、上传、预览、下载、分享外链与批量删除；
 * - Tab 2「外链分享」（仅 ext:file:share:manage 可见）：治理全租户外链状态、提取码保护态、复制与撤销。
 *
 * @author Ateng
 * @since 2026-12-04
 */
defineOptions({ name: 'ExtFile' });

type FileTabKey = 'ledger' | 'shares';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canViewLedger = computed<boolean>(() => authStore.hasPermission(FILE_PERMS.LIST));
const canManageShare = computed<boolean>(() => authStore.hasPermission(FILE_PERMS.SHARE_MANAGE));

const availableTabs = computed<FileTabKey[]>(() => {
  const tabs: FileTabKey[] = [];
  if (canViewLedger.value) {
    tabs.push('ledger');
  }
  if (canManageShare.value) {
    tabs.push('shares');
  }
  return tabs;
});

const activeTab = ref<FileTabKey>('ledger');
const visitedTabs = reactive<Set<FileTabKey>>(new Set());
const ledgerTabRef = ref<InstanceType<typeof ExtFileLedgerTab>>();
const shareTabRef = ref<InstanceType<typeof ExtFileShareTab>>();

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'ledger';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as FileTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function handleShareCreated(): Promise<void> {
  if (visitedTabs.has('shares') && shareTabRef.value) {
    await shareTabRef.value.refresh();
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
  <section data-testid="ext-file-page" :class="pageContainerClass">
    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无文件管理访问权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="ext-file-tabs"
      class="ext-file-tabs"
      :class="{ 'ext-file-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canViewLedger" name="ledger">
        <template #label>
          <span data-testid="ext-file-tab-ledger">文件台账</span>
        </template>
        <ExtFileLedgerTab
          v-if="visitedTabs.has('ledger')"
          ref="ledgerTabRef"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @share-created="handleShareCreated"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canManageShare" name="shares">
        <template #label>
          <span data-testid="ext-file-tab-shares">外链分享</span>
        </template>
        <ExtFileShareTab
          v-if="visitedTabs.has('shares')"
          ref="shareTabRef"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
        />
      </el-tab-pane>
    </el-tabs>
  </section>
</template>

<style scoped>
.ext-file-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-file-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-file-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-file-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-file-tabs--stacked,
.ext-file-tabs--stacked :deep(.el-tabs__content),
.ext-file-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
