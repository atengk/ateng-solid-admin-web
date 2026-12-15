<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElOption, ElSelect } from 'element-plus';
import { DictManager, type DictItem } from '@atengk/element-plus';
import type { FormWidget } from '@atengk/form-designer-vue/renderer';

/**
 * 规范表单系统字典下拉适配器（dict-select）：复用 DictManager 单飞缓存加载静态枚举或动态字典。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowDictSelectField' });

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

const loading = ref(false);
const options = ref<DictItem[]>([]);

const dictCode = computed<string>(() => {
  const raw = props.widget.props?.dictCode;
  return typeof raw === 'string' ? raw.trim() : '';
});

const multiple = computed<boolean>(() => Boolean(props.widget.props?.multiple));

async function loadOptions(code: string): Promise<void> {
  if (!code) {
    options.value = [];
    return;
  }
  loading.value = true;
  try {
    options.value = await DictManager.loadDict(code);
  } catch {
    options.value = [];
  } finally {
    loading.value = false;
  }
}

watch(
  dictCode,
  code => {
    void loadOptions(code);
  },
  { immediate: true },
);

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
  const map = new Map(options.value.map(item => [String(item.value), item.label]));
  if (Array.isArray(props.modelValue)) {
    return props.modelValue.length > 0
      ? props.modelValue.map(item => map.get(String(item)) ?? String(item)).join('、')
      : '-';
  }
  if (props.modelValue === null || props.modelValue === undefined || props.modelValue === '') {
    return '-';
  }
  const key = String(props.modelValue);
  return map.get(key) ?? key;
});
</script>

<template>
  <span v-if="readonly" class="wf-readonly-text">{{ readonlyText }}</span>
  <el-select
    v-else
    v-model="innerValue"
    :multiple="multiple"
    :loading="loading"
    :disabled="disabled"
    clearable
    filterable
    :placeholder="widget.placeholder || '请选择字典项'"
    class="w-full"
    @blur="onBlur?.()"
  >
    <el-option
      v-for="item in options"
      :key="String(item.value)"
      :label="item.label"
      :value="String(item.value)"
      :disabled="Boolean(item.disabled)"
    />
  </el-select>
</template>

<style scoped>
.wf-readonly-text {
  color: var(--solid-text-primary);
  font-size: 13px;
  line-height: 1.6;
}
</style>
