<script setup lang="ts">
import { computed } from 'vue';
import { ElCheckbox, ElCheckboxGroup } from 'element-plus';
import { getWidgetOptions, type FormWidget } from '@atengk/form-designer-vue/renderer';

/**
 * 规范表单复选框业务适配器：配置了选项列表时渲染多选组，未配置时渲染单布尔开关复选框。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowCheckboxField' });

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

const options = computed(() => getWidgetOptions(props.widget));
const isGroupMode = computed(() => options.value.length > 0);

const arrayValue = computed<Array<string | number>>({
  get: () =>
    Array.isArray(props.modelValue)
      ? props.modelValue.map(item => (typeof item === 'number' ? item : String(item)))
      : [],
  set: next => {
    emit('update:modelValue', next);
    props.onBlur?.();
  },
});

const boolValue = computed<boolean>({
  get: () => Boolean(props.modelValue),
  set: next => {
    emit('update:modelValue', next);
    props.onBlur?.();
  },
});

function toCheckboxOptionValue(raw: unknown): string | number | boolean {
  if (typeof raw === 'number' || typeof raw === 'boolean') {
    return raw;
  }
  return String(raw ?? '');
}

const readonlyText = computed<string>(() => {
  if (!isGroupMode.value) {
    return boolValue.value ? '是' : '否';
  }
  if (arrayValue.value.length === 0) {
    return '-';
  }
  return arrayValue.value
    .map(val => options.value.find(opt => String(opt.value) === String(val))?.label ?? String(val))
    .join('、');
});
</script>

<template>
  <span v-if="readonly" class="wf-readonly-text">{{ readonlyText }}</span>
  <el-checkbox-group v-else-if="isGroupMode" v-model="arrayValue" :disabled="disabled">
    <el-checkbox
      v-for="opt in options"
      :key="String(opt.value)"
      :value="toCheckboxOptionValue(opt.value)"
      :disabled="Boolean(opt.disabled)"
    >
      {{ opt.label }}
    </el-checkbox>
  </el-checkbox-group>
  <el-checkbox v-else v-model="boolValue" :disabled="disabled">
    {{ widget.props?.checkboxLabel || widget.label || '已确认' }}
  </el-checkbox>
</template>

<style scoped>
.wf-readonly-text {
  color: var(--solid-text-primary);
  font-size: 13px;
  line-height: 1.6;
}
</style>
