<script setup lang="ts">
import { ElButton, ElEmpty, ElOption, ElSelect } from 'element-plus';
import type { BackendFieldPermission } from '../../api/types';
import type { FormFieldPathEntry } from '../../workflowHelper';

/**
 * 节点字段权限矩阵编辑器：支持顶层字段、子表容器及 subformKey.childKey 二级列权限配置。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowFieldPermissionMatrix' });

const props = defineProps<{
  fields: readonly FormFieldPathEntry[];
  modelValue: Record<string, BackendFieldPermission>;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: Record<string, BackendFieldPermission>): void;
}>();

const permOptions: Array<{ label: string; value: BackendFieldPermission }> = [
  { label: '可编辑', value: 'EDITABLE' },
  { label: '只读', value: 'READONLY' },
  { label: '隐藏', value: 'HIDDEN' },
  { label: '必填', value: 'REQUIRED' },
];

function getPerm(path: string): BackendFieldPermission {
  return props.modelValue[path] ?? 'EDITABLE';
}

function setPerm(path: string, perm: BackendFieldPermission): void {
  emit('update:modelValue', {
    ...props.modelValue,
    [path]: perm,
  });
}

function setAll(perm: BackendFieldPermission): void {
  const next: Record<string, BackendFieldPermission> = {};
  for (const field of props.fields) {
    next[field.path] = perm;
  }
  emit('update:modelValue', next);
}
</script>

<template>
  <div class="wf-perm-matrix">
    <div class="mb-2 flex items-center justify-between gap-2">
      <span class="text-xs font-semibold text-ink-primary">字段权限矩阵</span>
      <div v-if="fields.length > 0 && !disabled" class="flex items-center gap-1">
        <el-button size="small" link type="primary" @click="setAll('EDITABLE')">全可编</el-button>
        <el-button size="small" link type="info" @click="setAll('READONLY')">全只读</el-button>
      </div>
    </div>

    <el-empty v-if="fields.length === 0" description="请先在表单设计步骤添加字段" :image-size="44" />
    <ul v-else class="wf-perm-list">
      <li
        v-for="field in fields"
        :key="field.path"
        :class="['wf-perm-row', field.isSubformChild && 'is-child']"
      >
        <div class="min-w-0 flex-1">
          <div class="truncate text-xs text-ink-primary">{{ field.label }}</div>
          <div class="truncate font-mono text-[10px] text-ink-muted">{{ field.path }}</div>
        </div>
        <el-select
          :model-value="getPerm(field.path)"
          size="small"
          :disabled="disabled"
          class="w-24 shrink-0"
          @update:model-value="val => setPerm(field.path, val)"
        >
          <el-option
            v-for="opt in permOptions"
            :key="opt.value"
            :label="opt.label"
            :value="opt.value"
          />
        </el-select>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.wf-perm-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wf-perm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--solid-border-light);
  border-radius: var(--solid-radius-sm);
  background-color: var(--solid-bg-subtle);
}

.wf-perm-row.is-child {
  margin-left: 12px;
}
</style>
