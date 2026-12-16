<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElDrawer, ElEmpty, ElSkeleton, ElTable, ElTableColumn, ElTag } from 'element-plus';
import { resolveContextualErrorMessage } from '@/utils/http';
import { listDefinitionVersions } from '../api/workflow';
import type { WorkflowDefinitionVersionVO } from '../api/types';
import { collectFormFieldEntries } from '../workflowHelper';
import WorkflowFlowViewerCard from './WorkflowFlowViewerCard.vue';

/**
 * 流程定义不可变历史版本快照预览抽屉（仅使用轻量 ./viewer 预览）。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowVersionDrawer' });

const props = defineProps<{
  modelValue: boolean;
  processKey: string;
  processName?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const loading = ref(false);
const errorText = ref('');
const versions = ref<WorkflowDefinitionVersionVO[]>([]);
const selectedVersionNo = ref<number | null>(null);

const activeVersion = computed<WorkflowDefinitionVersionVO | null>(
  () => versions.value.find(item => item.versionNo === selectedVersionNo.value) ?? versions.value[0] ?? null,
);

const fieldEntries = computed(() =>
  activeVersion.value ? collectFormFieldEntries(activeVersion.value.formSchema) : [],
);

async function loadVersions(): Promise<void> {
  if (!props.processKey) {
    return;
  }
  loading.value = true;
  errorText.value = '';
  try {
    const list = await listDefinitionVersions(props.processKey);
    versions.value = list;
    selectedVersionNo.value = list[0]?.versionNo ?? null;
  } catch (error) {
    errorText.value = resolveContextualErrorMessage(error, '加载历史版本列表失败');
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.modelValue, props.processKey] as const,
  ([visible]) => {
    if (visible) {
      void loadVersions();
    }
  },
  { immediate: true },
);
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="`历史发布版本 · ${processName || processKey}`"
    size="920px"
    destroy-on-close
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <el-skeleton v-if="loading" :rows="6" animated />
    <el-empty v-else-if="errorText" :description="errorText" />
    <el-empty v-else-if="versions.length === 0" description="该流程尚未发布任何不可变版本" />

    <div v-else class="wf-version-grid">
      <ul class="wf-version-list" aria-label="版本快照列表">
        <li v-for="ver in versions" :key="ver.id">
          <button
            type="button"
            :class="['wf-version-btn', activeVersion?.versionNo === ver.versionNo && 'is-active']"
            @click="selectedVersionNo = ver.versionNo"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono font-semibold">v{{ ver.versionNo }}</span>
              <el-tag size="small" effect="plain">{{ ver.categoryLabel || ver.category }}</el-tag>
            </div>
            <div class="mt-1 truncate text-xs text-ink-secondary">{{ ver.name }}</div>
            <div class="mt-1 text-xs text-ink-muted tabular-nums">{{ ver.createTime || '-' }}</div>
          </button>
        </li>
      </ul>

      <div v-if="activeVersion" class="min-w-0 space-y-4">
        <WorkflowFlowViewerCard :graph="activeVersion.graph" height="320px" :focus-active-node="false" />
        <div>
          <div class="mb-2 text-sm font-semibold text-ink-primary">
            表单字段清单（共 {{ fieldEntries.length }} 项）
          </div>
          <el-table :data="fieldEntries" size="small" border>
            <el-table-column prop="path" label="字段路径" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="font-mono text-xs">{{ row.path }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="label" label="字段名称" min-width="160" show-overflow-tooltip />
            <el-table-column prop="type" label="控件类型" width="130">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ row.type }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped>
.wf-version-grid {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.wf-version-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wf-version-btn {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-surface);
  color: var(--solid-text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.wf-version-btn:hover {
  background-color: var(--solid-bg-subtle);
}

.wf-version-btn.is-active {
  border-color: var(--solid-primary);
  background-color: var(--solid-primary-soft);
}
</style>
