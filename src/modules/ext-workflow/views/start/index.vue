<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElSkeleton,
  ElTabPane,
  ElTabs,
  ElTag,
} from 'element-plus';
import { EditPen, Refresh, Search } from '@element-plus/icons-vue';
import { useTenantStore } from '@/stores/tenant';
import { resolveContextualErrorMessage } from '@/utils/http';
import { listAvailableDefinitions } from '../../api/workflow';
import type { WorkflowAvailableDefinitionVO } from '../../api/types';
import WorkflowStartDrawer from '../../components/WorkflowStartDrawer.vue';
import { resetWorkflowRecipientsCache } from '../../composables/useWorkflowRecipients';
import {
  WORKFLOW_CATEGORY_OPTIONS,
  WORKFLOW_OBSERVATION_BLOCKED_TIP,
} from '../../workflowHelper';

/**
 * 发起申请页（菜单 59100）：按分类与关键字检索当前用户有权发起的已发布审批流程。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtWorkflowStart' });

const tenantStore = useTenantStore();

const loading = ref(false);
const definitions = ref<WorkflowAvailableDefinitionVO[]>([]);
const activeCategory = ref('ALL');
const keyword = ref('');
const drawerVisible = ref(false);
const selectedDefinition = ref<WorkflowAvailableDefinitionVO | null>(null);

const isObserving = computed(() => tenantStore.isObservingTenant);

const filteredDefinitions = computed<WorkflowAvailableDefinitionVO[]>(() => {
  const kw = keyword.value.trim().toLowerCase();
  return definitions.value.filter(item => {
    if (activeCategory.value !== 'ALL' && item.category !== activeCategory.value) {
      return false;
    }
    if (!kw) {
      return true;
    }
    return (
      item.name.toLowerCase().includes(kw) ||
      item.processKey.toLowerCase().includes(kw) ||
      (item.categoryLabel ?? '').toLowerCase().includes(kw)
    );
  });
});

async function loadDefinitions(): Promise<void> {
  if (isObserving.value) {
    definitions.value = [];
    return;
  }
  loading.value = true;
  try {
    definitions.value = await listAvailableDefinitions();
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '加载可发起流程列表失败'));
  } finally {
    loading.value = false;
  }
}

function openStartDrawer(def: WorkflowAvailableDefinitionVO): void {
  if (isObserving.value) {
    ElMessage.warning(WORKFLOW_OBSERVATION_BLOCKED_TIP);
    return;
  }
  selectedDefinition.value = def;
  drawerVisible.value = true;
}

onMounted(() => {
  void loadDefinitions();
});

watch(
  () => tenantStore.activeTenantId,
  () => {
    resetWorkflowRecipientsCache();
    drawerVisible.value = false;
    void loadDefinitions();
  },
);
</script>

<template>
  <div class="flex flex-col gap-3">
    <el-alert
      v-if="isObserving"
      type="warning"
      :title="WORKFLOW_OBSERVATION_BLOCKED_TIP"
      :closable="false"
      show-icon
    />

    <div class="wf-panel">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <el-tabs v-model="activeCategory" class="wf-category-tabs">
          <el-tab-pane label="全部" name="ALL" />
          <el-tab-pane
            v-for="cat in WORKFLOW_CATEGORY_OPTIONS"
            :key="cat.value"
            :label="cat.label"
            :name="cat.value"
          />
        </el-tabs>

        <div class="flex items-center gap-2">
          <el-input
            v-model="keyword"
            clearable
            placeholder="搜索流程名称或编码"
            :prefix-icon="Search"
            class="w-60"
          />
          <el-button :icon="Refresh" :loading="loading" @click="loadDefinitions">刷新</el-button>
        </div>
      </div>

      <el-skeleton v-if="loading" :rows="6" animated class="mt-4" />
      <el-empty
        v-else-if="filteredDefinitions.length === 0"
        :description="isObserving ? '观察态不可发起申请，请切回平台默认租户' : '暂无可发起的审批流程'"
        class="py-10"
      />

      <div v-else class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="def in filteredDefinitions"
          :key="`${def.processKey}-${def.versionNo}`"
          type="button"
          class="wf-start-card"
          :data-testid="`start-card-${def.processKey}`"
          @click="openStartDrawer(def)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="truncate text-base font-semibold text-ink-primary">{{ def.name }}</div>
              <div class="mt-1 truncate font-mono text-xs text-ink-muted">{{ def.processKey }}</div>
            </div>
            <el-tag size="small" effect="plain" class="shrink-0">
              {{ def.categoryLabel || def.category }}
            </el-tag>
          </div>
          <div class="mt-4 flex items-center justify-between text-xs text-ink-secondary">
            <span class="font-mono tabular-nums">发布版本 v{{ def.versionNo }}</span>
            <span class="inline-flex items-center gap-1 font-medium text-brand">
              <EditPen class="h-3.5 w-3.5" aria-hidden="true" />
              立即发起
            </span>
          </div>
        </button>
      </div>
    </div>

    <WorkflowStartDrawer
      v-model="drawerVisible"
      :definition="selectedDefinition"
      @submitted="loadDefinitions"
    />
  </div>
</template>

<style scoped>
.wf-panel {
  padding: 16px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
}

.wf-category-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}

.wf-start-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 100%;
  padding: 16px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.wf-start-card:hover {
  border-color: var(--solid-primary);
  background-color: var(--solid-primary-soft);
}

.wf-start-card:focus-visible {
  outline: none;
  box-shadow: var(--solid-shadow-focus);
}
</style>
