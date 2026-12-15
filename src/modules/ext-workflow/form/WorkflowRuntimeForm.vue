<script setup lang="ts">
import { computed, ref } from 'vue';
import '@atengk/form-designer-vue/style.css';
import {
  AtengFormRenderer,
  type FormRendererInstance,
  type FormSchema,
  type FormValidationErrors,
} from '@atengk/form-designer-vue/renderer';
import type { BackendFieldPermission } from '../api/types';
import { normalizeToFormSchema, toFrontendFieldPermissions } from '../workflowHelper';
import { getWorkflowFormRegistry } from './workflowFormRegistry';

/**
 * 工作流轻量化运行态表单渲染封装（仅依赖 @atengk/form-designer-vue/renderer 与 14 控件白名单注册表）。
 * 自动将后端 { widgets } 归一化为 FormSchema，并将大写字段权限转为小写 FieldPermissionMatrix。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowRuntimeForm' });

const props = withDefaults(
  defineProps<{
    schema?: Record<string, unknown> | FormSchema | null;
    formData?: Record<string, unknown>;
    fieldPermissions?: Record<string, BackendFieldPermission | string> | null;
    readonly?: boolean;
    disabled?: boolean;
  }>(),
  {
    schema: null,
    formData: () => ({}),
    fieldPermissions: null,
    readonly: false,
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: 'update:formData', value: Record<string, unknown>): void;
}>();

const rendererRef = ref<FormRendererInstance | null>(null);
const registry = getWorkflowFormRegistry();

const normalizedSchema = computed<FormSchema>(() => {
  if (props.schema && Array.isArray((props.schema as FormSchema).widgetList)) {
    return props.schema as FormSchema;
  }
  return normalizeToFormSchema(props.schema as Record<string, unknown> | null | undefined);
});

const normalizedPermissions = computed(() =>
  toFrontendFieldPermissions(props.fieldPermissions),
);

const innerFormData = computed<Record<string, unknown>>({
  get: () => props.formData ?? {},
  set: next => {
    emit('update:formData', next);
  },
});

async function validate(): Promise<{ valid: boolean; errors: FormValidationErrors }> {
  if (!rendererRef.value) {
    return { valid: true, errors: {} };
  }
  return rendererRef.value.validate();
}

function getFormData(): Record<string, unknown> {
  return rendererRef.value ? rendererRef.value.getFormData() : { ...(props.formData ?? {}) };
}

function setFormData(data: Record<string, unknown>): void {
  rendererRef.value?.setFormData(data);
}

function resetFields(): void {
  rendererRef.value?.resetFields();
}

defineExpose({
  validate,
  getFormData,
  setFormData,
  resetFields,
});
</script>

<template>
  <div class="wf-runtime-form">
    <div
      v-if="normalizedSchema.widgetList.length === 0"
      class="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-ink-muted"
    >
      当前流程未配置表单字段
    </div>
    <AtengFormRenderer
      v-else
      ref="rendererRef"
      v-model:form-data="innerFormData"
      :schema="normalizedSchema"
      :permissions="normalizedPermissions"
      :readonly="readonly"
      :disabled="disabled"
      :registry="registry"
    />
  </div>
</template>

<style scoped>
.wf-runtime-form {
  width: 100%;
}
</style>
