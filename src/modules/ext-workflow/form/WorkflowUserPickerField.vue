<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElOption, ElSelect } from 'element-plus';
import type { FormWidget } from '@atengk/form-designer-vue/renderer';
import { useWorkflowRecipients } from '../composables/useWorkflowRecipients';

/**
 * 规范表单在职人员选择器（user-picker）：对接统一选人非敏感端点，支持关键字远程检索与多选。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowUserPickerField' });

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

const { users, ensureLoaded, searchUsers, formatUserLabel } = useWorkflowRecipients();
const searching = ref(false);

const multiple = computed<boolean>(() => Boolean(props.widget.props?.multiple));

onMounted(() => {
  void ensureLoaded().catch(() => {
    // 选人选项加载失败时保持空列表，避免阻塞表单首屏渲染
  });
});

async function handleRemoteSearch(query: string): Promise<void> {
  searching.value = true;
  try {
    await searchUsers(query);
  } catch {
    // 检索失败保留已有缓存选项
  } finally {
    searching.value = false;
  }
}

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
      ? props.modelValue.map(id => formatUserLabel(String(id))).join('、')
      : '-';
  }
  if (props.modelValue === null || props.modelValue === undefined || props.modelValue === '') {
    return '-';
  }
  return formatUserLabel(String(props.modelValue));
});
</script>

<template>
  <span v-if="readonly" class="wf-readonly-text">{{ readonlyText }}</span>
  <el-select
    v-else
    v-model="innerValue"
    :multiple="multiple"
    :loading="searching"
    :disabled="disabled"
    clearable
    filterable
    remote
    :remote-method="handleRemoteSearch"
    :placeholder="widget.placeholder || '搜索并选择成员'"
    class="w-full"
    @blur="onBlur?.()"
  >
    <el-option
      v-for="u in users"
      :key="u.userId"
      :label="u.nickname ? `${u.nickname} (${u.username})` : u.username"
      :value="u.userId"
    >
      <div class="flex items-center justify-between gap-2">
        <span>{{ u.nickname || u.username }}</span>
        <span class="text-xs text-ink-muted">{{ u.deptName || u.username }}</span>
      </div>
    </el-option>
  </el-select>
</template>

<style scoped>
.wf-readonly-text {
  color: var(--solid-text-primary);
  font-size: 13px;
  line-height: 1.6;
}
</style>
