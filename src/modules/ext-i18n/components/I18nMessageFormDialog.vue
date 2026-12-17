<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import type { CommonStatus } from '@/api/types';
import {
  createI18nMessage,
  updateI18nMessage,
  upsertI18nMessage,
  type I18nLanguageVO,
  type I18nMessageMergedVO,
} from '../api/i18n';
import {
  I18N_CATEGORY_OPTIONS,
  MAX_MESSAGE_VALUE_LENGTH,
  resolveUnhandledI18nErrorMessage,
  validateMessageKeyAndPrefix,
  type I18nMessageCategory,
} from '../i18nHelper';

/**
 * 动态多语言词条新增、编辑与租户一键覆写弹窗（560px）：
 * 新增时实时校验词条键名格式、原型污染防护及 5 类正交命名空间前缀规则；
 * 覆写模式同步回显平台基线原文作为参照。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nMessageFormDialog' });

const props = defineProps<{
  /** 弹窗显示状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit' | 'override';
  /** 当前可选语种清单。 */
  languages: I18nLanguageVO[];
  /** 新增时的默认目标语种。 */
  defaultLocaleCode?: string;
  /** 编辑或覆写模式的目标合并词条行。 */
  targetRow?: I18nMessageMergedVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', info: { localeCode: string; category: I18nMessageCategory }): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isCreate = computed<boolean>(() => props.mode === 'create');
const isOverride = computed<boolean>(() => props.mode === 'override');
const dialogTitle = computed<string>(() => {
  if (props.mode === 'override') {
    return '租户覆写词条';
  }
  if (props.mode === 'edit') {
    return '修改多语言词条';
  }
  return '新增多语言词条';
});

const formRef = ref<FormInstance>();
const saving = ref<boolean>(false);
const submitError = ref<string>('');

const form = reactive({
  localeCode: '',
  category: 'UI' as I18nMessageCategory,
  messageKey: '',
  messageValue: '',
  status: 0 as CommonStatus,
  remark: '',
});

const selectedCategoryHint = computed<string>(
  () =>
    I18N_CATEGORY_OPTIONS.find(item => item.value === form.category)?.prefixHint ?? '',
);

const rules = computed<FormRules>(() => ({
  localeCode: [{ required: true, message: '请选择目标语种', trigger: 'change' }],
  category: [{ required: true, message: '请选择词条分类', trigger: 'change' }],
  messageKey: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        if (!isCreate.value) {
          callback();
          return;
        }
        const err = validateMessageKeyAndPrefix(value ?? '', form.category);
        if (err) {
          callback(new Error(err));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  messageValue: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error('译文内容不能为空'));
          return;
        }
        if ((value ?? '').length > MAX_MESSAGE_VALUE_LENGTH) {
          callback(new Error(`译文内容不能超过 ${MAX_MESSAGE_VALUE_LENGTH} 个字符`));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  remark: [{ max: 255, message: '备注长度不能超过 255 个字符', trigger: 'blur' }],
}));

function syncInitialForm(): void {
  submitError.value = '';
  const row = props.targetRow;
  if (!isCreate.value && row) {
    form.localeCode = row.localeCode;
    form.category = row.category;
    form.messageKey = row.messageKey;
    form.messageValue =
      props.mode === 'override'
        ? row.overrideValue ?? row.platformValue ?? row.effectiveValue ?? ''
        : row.overrideValue ?? row.effectiveValue ?? '';
    form.status = row.status ?? 0;
    form.remark = row.remark ?? '';
  } else {
    form.localeCode =
      props.defaultLocaleCode ||
      props.languages.find(item => item.status === 0)?.localeCode ||
      'zh-CN';
    form.category = 'UI';
    form.messageKey = '';
    form.messageValue = '';
    form.status = 0;
    form.remark = '';
  }
  formRef.value?.clearValidate();
}

watch(
  () => [props.modelValue, props.mode, props.targetRow] as const,
  ([opened]) => {
    if (opened) {
      syncInitialForm();
    } else {
      submitError.value = '';
    }
  },
);

async function handleConfirm(): Promise<void> {
  if (saving.value) {
    return;
  }
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) {
    return;
  }
  saving.value = true;
  submitError.value = '';
  try {
    const trimmedValue = form.messageValue.trim();
    const trimmedRemark = form.remark.trim() || null;
    if (props.mode === 'create') {
      await createI18nMessage({
        localeCode: form.localeCode,
        category: form.category,
        messageKey: form.messageKey.trim(),
        messageValue: trimmedValue,
        status: form.status,
        remark: trimmedRemark,
      });
      ElMessage.success('已新增多语言词条');
    } else if (props.mode === 'override' || !props.targetRow?.id) {
      await upsertI18nMessage({
        localeCode: form.localeCode,
        category: form.category,
        messageKey: form.messageKey.trim(),
        messageValue: trimmedValue,
        status: form.status,
        remark: trimmedRemark,
      });
      ElMessage.success(props.mode === 'override' ? '已保存租户覆写词条' : '已补译并保存词条');
    } else {
      await updateI18nMessage(props.targetRow.id, {
        messageValue: trimmedValue,
        status: form.status,
        remark: trimmedRemark,
      });
      ElMessage.success('已更新多语言词条');
    }
    visible.value = false;
    emit('saved', { localeCode: form.localeCode, category: form.category });
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '保存词条失败，请检查键名或输入内容');
    if (msg) {
      submitError.value = msg;
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="dialogTitle"
    width="560px"
    :confirm-text="isOverride ? '保存覆写' : '保存词条'"
    :confirm-loading="saving"
    @confirm="handleConfirm"
    @closed="syncInitialForm"
  >
    <FormErrorBanner :message="submitError" test-id="i18n-msg-form-error" />

    <div
      v-if="isOverride && targetRow?.platformValue"
      class="mb-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-regular"
    >
      <div class="font-medium text-ink">平台基线参考译文：</div>
      <div class="mt-1 break-all text-ink-secondary">{{ targetRow.platformValue }}</div>
    </div>

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :validate-on-rule-change="false"
    >
      <div class="grid grid-cols-2 gap-4">
        <el-form-item label="目标语种" prop="localeCode">
          <el-select v-model="form.localeCode" :disabled="!isCreate" class="!w-full">
            <el-option
              v-for="lang in languages"
              :key="lang.localeCode"
              :label="`${lang.displayName} (${lang.localeCode})`"
              :value="lang.localeCode"
              :disabled="lang.status !== 0"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="词条分类" prop="category">
          <el-select v-model="form.category" :disabled="!isCreate" class="!w-full">
            <el-option
              v-for="cat in I18N_CATEGORY_OPTIONS"
              :key="cat.value"
              :label="cat.label"
              :value="cat.value"
            />
          </el-select>
        </el-form-item>
      </div>

      <el-form-item label="词条键名" prop="messageKey">
        <el-input
          v-model="form.messageKey"
          data-testid="i18n-msg-key-input"
          class="font-mono-data"
          :disabled="!isCreate"
          :readonly="!isCreate"
          maxlength="191"
          placeholder="如 ui.login.submit / error.101002 / dict.sys_user_gender.0"
        />
        <div v-if="isCreate" class="mt-1 text-[11px] text-ink-muted">
          命名约束：{{ selectedCategoryHint }}
        </div>
      </el-form-item>

      <el-form-item label="译文内容" prop="messageValue">
        <el-input
          v-model="form.messageValue"
          data-testid="i18n-msg-value-input"
          type="textarea"
          :rows="3"
          :maxlength="MAX_MESSAGE_VALUE_LENGTH"
          show-word-limit
          placeholder="请输入对应语种的译文文案"
        />
      </el-form-item>

      <el-form-item label="启停状态" prop="status">
        <el-radio-group v-model="form.status">
          <el-radio :value="0">启用</el-radio>
          <el-radio :value="1">停用</el-radio>
        </el-radio-group>
      </el-form-item>

      <el-form-item label="备注" prop="remark">
        <el-input
          v-model="form.remark"
          maxlength="255"
          placeholder="可选，记录上下文或使用场景"
        />
      </el-form-item>
    </el-form>
  </AtengDialog>
</template>

<style scoped></style>
