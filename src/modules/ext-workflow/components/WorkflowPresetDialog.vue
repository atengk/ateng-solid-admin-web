<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElDialog,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElSkeleton,
  ElTag,
} from 'element-plus';
import { resolveContextualErrorMessage } from '@/utils/http';
import { listWorkflowPresets, saveDefinitionDraft } from '../api/workflow';
import type { WorkflowPresetVO } from '../api/types';

/**
 * 从内置只读预设示范模板一键初始化流程草稿弹窗。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowPresetDialog' });

const props = defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', processKey: string, openDesigner: boolean): void;
}>();

const loading = ref(false);
const saving = ref(false);
const presets = ref<WorkflowPresetVO[]>([]);
const selectedKey = ref('');
const processKey = ref('');
const name = ref('');

const activePreset = computed<WorkflowPresetVO | null>(
  () => presets.value.find(item => item.presetKey === selectedKey.value) ?? null,
);

function selectPreset(preset: WorkflowPresetVO): void {
  selectedKey.value = preset.presetKey;
  const suffix = Date.now().toString(36).slice(-4);
  processKey.value = `${preset.suggestedKey}_${suffix}`;
  name.value = preset.name;
}

async function loadPresets(): Promise<void> {
  loading.value = true;
  try {
    const list = await listWorkflowPresets();
    presets.value = list;
    if (list[0]) {
      selectPreset(list[0]);
    }
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '加载预设示范模板失败'));
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.modelValue,
  visible => {
    if (visible) {
      void loadPresets();
    }
  },
);

async function submit(openDesigner: boolean): Promise<void> {
  if (!activePreset.value || saving.value) {
    return;
  }
  const cleanKey = processKey.value.trim();
  const cleanName = name.value.trim();
  if (!cleanKey || !/^[a-zA-Z][a-zA-Z0-9_]{1,63}$/.test(cleanKey)) {
    ElMessage.warning('流程编码须以字母开头，仅含字母、数字与下划线（2~64 位）');
    return;
  }
  if (!cleanName) {
    ElMessage.warning('请输入流程名称');
    return;
  }
  saving.value = true;
  try {
    await saveDefinitionDraft({
      processKey: cleanKey,
      name: cleanName,
      category: activePreset.value.category,
      graph: activePreset.value.graph,
      formSchema: activePreset.value.formSchema,
      fieldPermissions: activePreset.value.fieldPermissions,
      policy: activePreset.value.policy,
    });
    ElMessage.success(`已从预设模板创建草稿「${cleanName}」`);
    emit('update:modelValue', false);
    emit('created', cleanKey, openDesigner);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '从预设模板创建草稿失败'));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="从内置预设模板创建流程"
    width="640px"
    destroy-on-close
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <el-skeleton v-if="loading" :rows="5" animated />
    <el-empty v-else-if="presets.length === 0" description="暂无可用预设模板" />

    <div v-else class="space-y-4">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          v-for="preset in presets"
          :key="preset.presetKey"
          type="button"
          :class="['wf-preset-card', selectedKey === preset.presetKey && 'is-active']"
          @click="selectPreset(preset)"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-ink-primary">{{ preset.name }}</span>
            <el-tag size="small" effect="plain">{{ preset.categoryLabel || preset.category }}</el-tag>
          </div>
          <p class="mt-1.5 mb-0 text-xs text-ink-secondary leading-relaxed">
            {{ preset.description }}
          </p>
        </button>
      </div>

      <el-form label-position="top">
        <el-form-item label="流程编码（processKey）" required>
          <el-input v-model="processKey" placeholder="例如 leave_apply_01" />
        </el-form-item>
        <el-form-item label="流程名称" required>
          <el-input v-model="name" placeholder="请输入流程显示名称" />
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <el-button @click="emit('update:modelValue', false)">取消</el-button>
        <el-button plain :loading="saving" :disabled="!activePreset" @click="submit(false)">
          仅创建草稿
        </el-button>
        <el-button type="primary" :loading="saving" :disabled="!activePreset" @click="submit(true)">
          创建并打开设计器
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.wf-preset-card {
  padding: 12px 14px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.wf-preset-card:hover {
  background-color: var(--solid-bg-subtle);
}

.wf-preset-card.is-active {
  border-color: var(--solid-primary);
  background-color: var(--solid-primary-soft);
}
</style>
