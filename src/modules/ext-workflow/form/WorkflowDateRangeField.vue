<script setup lang="ts">
import { computed } from 'vue';
import { ElDatePicker } from 'element-plus';
import type { FormWidget } from '@atengk/form-designer-vue/renderer';

/**
 * 规范表单日期区间适配器（date-range）：默认 YYYY-MM-DD 字符串数组，只读态渲染清晰文本区间。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowDateRangeField' });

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

const valueFormat = computed<string>(() => {
  const raw = props.widget.props?.valueFormat;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'YYYY-MM-DD';
});

const pickerType = computed<'daterange' | 'datetimerange' | 'monthrange'>(() => {
  const raw = props.widget.props?.pickerType;
  if (raw === 'datetimerange' || raw === 'monthrange') {
    return raw;
  }
  return 'daterange';
});

const rangeValue = computed<[string, string] | null>({
  get: (): [string, string] | null => {
    if (Array.isArray(props.modelValue) && props.modelValue.length >= 2) {
      const tuple: [string, string] = [
        String(props.modelValue[0] ?? ''),
        String(props.modelValue[1] ?? ''),
      ];
      return tuple;
    }
    return null;
  },
  set: (next: [string, string] | null) => {
    emit('update:modelValue', next ?? []);
    props.onBlur?.();
  },
});

const readonlyText = computed<string>(() => {
  if (!rangeValue.value || (!rangeValue.value[0] && !rangeValue.value[1])) {
    return '-';
  }
  return `${rangeValue.value[0] || '-'} 至 ${rangeValue.value[1] || '-'}`;
});
</script>

<template>
  <span v-if="readonly" class="wf-readonly-text tabular-nums">{{ readonlyText }}</span>
  <el-date-picker
    v-else
    v-model="rangeValue"
    :type="pickerType"
    :value-format="valueFormat"
    :disabled="disabled"
    range-separator="至"
    :start-placeholder="String(widget.props?.startPlaceholder ?? '开始日期')"
    :end-placeholder="String(widget.props?.endPlaceholder ?? '结束日期')"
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
