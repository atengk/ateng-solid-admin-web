<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElRadio,
  ElRadioGroup,
  ElSwitch,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import type { CommonStatus } from '@/api/types';
import {
  createI18nLanguage,
  getI18nLanguageDetail,
  updateI18nLanguage,
} from '../api/i18n';
import { isValidBcp47LocaleCode, resolveUnhandledI18nErrorMessage } from '../i18nHelper';

/**
 * 平台全局语种新增与编辑弹窗（520px）：
 * 新增时严格校验 BCP-47 语种标签格式；编辑时锁定 `localeCode` 仅更新展示名称、排序与备注。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nLanguageFormDialog' });

const props = defineProps<{
  /** 弹窗显示状态（v-model）。 */
  modelValue: boolean;
  /** 表单模式（新增 / 编辑）。 */
  mode: 'create' | 'edit';
  /** 编辑目标语种主键。 */
  languageId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEdit = computed<boolean>(() => props.mode === 'edit');
const formRef = ref<FormInstance>();
const loadingDetail = ref<boolean>(false);
const saving = ref<boolean>(false);
const submitError = ref<string>('');

const form = reactive({
  localeCode: '',
  displayName: '',
  englishName: '',
  sort: 10,
  status: 0 as CommonStatus,
  isDefault: false,
  remark: '',
});

const rules: FormRules = {
  localeCode: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        if (isEdit.value) {
          callback();
          return;
        }
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error('请输入 BCP-47 语种编码'));
          return;
        }
        if (!isValidBcp47LocaleCode(trimmed)) {
          callback(new Error('语种编码格式不合法（如 zh-CN、en-US、ja-JP）'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  displayName: [
    { required: true, message: '请输入母语展示名称', trigger: 'blur' },
    { max: 64, message: '母语展示名称长度不能超过 64 个字符', trigger: 'blur' },
  ],
  englishName: [{ max: 64, message: '英文辅助名称长度不能超过 64 个字符', trigger: 'blur' }],
  remark: [{ max: 255, message: '备注长度不能超过 255 个字符', trigger: 'blur' }],
};

function resetForm(): void {
  submitError.value = '';
  form.localeCode = '';
  form.displayName = '';
  form.englishName = '';
  form.sort = 10;
  form.status = 0;
  form.isDefault = false;
  form.remark = '';
  formRef.value?.clearValidate();
}

async function loadDetail(): Promise<void> {
  if (!isEdit.value || !props.languageId) {
    resetForm();
    return;
  }
  resetForm();
  loadingDetail.value = true;
  try {
    const detail = await getI18nLanguageDetail(props.languageId);
    form.localeCode = detail.localeCode;
    form.displayName = detail.displayName;
    form.englishName = detail.englishName ?? '';
    form.sort = detail.sort ?? 0;
    form.status = detail.status;
    form.isDefault = Boolean(detail.isDefault);
    form.remark = detail.remark ?? '';
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '读取语种详情失败，请稍后重试');
    if (msg) {
      submitError.value = msg;
    }
  } finally {
    loadingDetail.value = false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.languageId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    } else {
      submitError.value = '';
    }
  },
);

async function handleConfirm(): Promise<void> {
  if (saving.value || loadingDetail.value) {
    return;
  }
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) {
    return;
  }
  saving.value = true;
  submitError.value = '';
  try {
    if (isEdit.value && props.languageId) {
      await updateI18nLanguage(props.languageId, {
        displayName: form.displayName.trim(),
        englishName: form.englishName.trim() || null,
        sort: form.sort,
        remark: form.remark.trim() || null,
      });
      ElMessage.success(`已更新语种【${form.displayName.trim()}】`);
    } else {
      await createI18nLanguage({
        localeCode: form.localeCode.trim(),
        displayName: form.displayName.trim(),
        englishName: form.englishName.trim() || null,
        sort: form.sort,
        status: form.status,
        isDefault: form.status === 0 ? form.isDefault : false,
        remark: form.remark.trim() || null,
      });
      ElMessage.success(`已新增语种【${form.displayName.trim()}】`);
    }
    visible.value = false;
    emit('saved');
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '保存语种配置失败，请核对表单输入');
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
    :title="isEdit ? '编辑平台语种' : '新增平台语种'"
    width="520px"
    :confirm-text="isEdit ? '保存配置' : '确认新增'"
    :confirm-loading="saving"
    @confirm="handleConfirm"
    @closed="resetForm"
  >
    <FormErrorBanner :message="submitError" test-id="i18n-lang-form-error" />

    <el-form
      ref="formRef"
      v-loading="loadingDetail"
      :model="form"
      :rules="rules"
      label-position="top"
      :validate-on-rule-change="false"
    >
      <el-form-item label="语种编码 (BCP-47)" prop="localeCode">
        <el-input
          v-model="form.localeCode"
          data-testid="i18n-lang-code-input"
          class="font-mono-data"
          :disabled="isEdit"
          :readonly="isEdit"
          maxlength="32"
          placeholder="如 zh-CN、en-US、ja-JP"
        />
      </el-form-item>

      <el-form-item label="母语展示名称" prop="displayName">
        <el-input
          v-model="form.displayName"
          data-testid="i18n-lang-display-input"
          maxlength="64"
          placeholder="如 日本語、Deutsch、Français"
        />
      </el-form-item>

      <el-form-item label="英文辅助名称" prop="englishName">
        <el-input
          v-model="form.englishName"
          data-testid="i18n-lang-english-input"
          maxlength="64"
          placeholder="可选，如 Japanese"
        />
      </el-form-item>

      <div class="grid grid-cols-2 gap-4">
        <el-form-item label="排序号" prop="sort">
          <el-input-number v-model="form.sort" :min="0" :max="99999" class="!w-full" />
        </el-form-item>

        <el-form-item v-if="!isEdit" label="启停状态" prop="status">
          <el-radio-group v-model="form.status">
            <el-radio :value="0">启用</el-radio>
            <el-radio :value="1">停用</el-radio>
          </el-radio-group>
        </el-form-item>
      </div>

      <el-form-item v-if="!isEdit" label="设为系统默认语种">
        <el-switch
          v-model="form.isDefault"
          :disabled="form.status !== 0"
          inline-prompt
          active-text="是"
          inactive-text="否"
        />
      </el-form-item>

      <el-form-item label="备注" prop="remark">
        <el-input
          v-model="form.remark"
          type="textarea"
          :rows="2"
          maxlength="255"
          placeholder="可选备注说明"
        />
      </el-form-item>
    </el-form>
  </AtengDialog>
</template>

<style scoped></style>
