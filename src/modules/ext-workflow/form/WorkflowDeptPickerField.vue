<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { ElTreeSelect } from 'element-plus';
import type { FormWidget } from '@atengk/form-designer-vue/renderer';
import { useWorkflowRecipients } from '../composables/useWorkflowRecipients';

/**
 * 规范表单部门树选择器（dept-picker）：对接统一选人非敏感端点渲染部门层级树。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowDeptPickerField' });

const props = defineProps<{
  widget: FormWidget;
  modelValue: unknown;
  disabled?: boolean;
  readonly?: boolean;
  onBlur?: () => void;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: unknown): void;
}>();

const { departments, ensureLoaded, formatDeptLabel } = useWorkflowRecipients();

const multiple = computed<boolean>(() => Boolean(props.widget.props?.multiple));

onMounted(() => {
  void ensureLoaded().catch(() => {
    // 部门选项加载失败时保持空树，避免阻塞表单首屏渲染
  });
});

const innerValue = computed<string | string[] | undefined>({
  get: () => {
    if (multiple.value) {
      return Array.isArray(props.modelValue) ? props.modelValue.map(String) : [];
    }
    return props.modelValue === null || props.modelValue === undefined || props.modelValue === ''
      ? undefined
      : String(props.modelValue);
  },
  set: next => {
    emit('update:modelValue', next ?? (multiple.value ? [] : ''));
  },
});

const readonlyText = computed<string>(() => {
  if (Array.isArray(props.modelValue)) {
    return props.modelValue.length > 0
      ? props.modelValue.map(id => formatDeptLabel(String(id))).join('、')
      : '-';
  }
  if (props.modelValue === null || props.modelValue === undefined || props.modelValue === '') {
    return '-';
  }
  return formatDeptLabel(String(props.modelValue));
});
</script>

<template>
  <span v-if="readonly" class="wf-readonly-text">{{ readonlyText }}</span>
  <el-tree-select
    v-else
    v-model="innerValue"
    :data="departments"
    node-key="id"
    :props="{ label: 'deptName', children: 'children' }"
    :multiple="multiple"
    :disabled="disabled"
    check-strictly
    clearable
    filterable
    :render-after-expand="false"
    :placeholder="widget.placeholder || '请选择部门'"
    class="w-full"
    @blur="onBlur?.()"
  />
</template>

<style scoped>
.wf-readonly-text {
  color: var(--solid-text-primary);
  font-size: 13px;
  line-height: 1.6;
}
</style>
