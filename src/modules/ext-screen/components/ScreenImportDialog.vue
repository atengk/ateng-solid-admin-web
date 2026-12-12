<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import { importScreen } from '../api/screenAdmin';
import type { ScreenDetailVO, ScreenPageItemVO } from '../api/types';
import { parseImportedScreenJson } from '../screenHelper';

/**
 * 导入脱敏大屏 JSON 载体弹窗（620px）：
 * 支持选择本地 .json 文件或粘贴文本，支持 CREATE（新建草稿）与 OVERWRITE_DRAFT（覆盖已有大屏草稿）。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenImportDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 可选用于覆盖导入的目标大屏列表。 */
  screenOptions: readonly ScreenPageItemVO[];
  /** 是否允许新建导入。 */
  canCreate: boolean;
  /** 是否允许覆盖草稿导入。 */
  canDesign: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'imported', detail: ScreenDetailVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const submitError = ref<string>('');

interface ScreenImportFormState {
  mode: 'CREATE' | 'OVERWRITE_DRAFT';
  targetScreenId: string;
  screenName: string;
  screenCode: string;
  description: string;
  rawJson: string;
}

const form = reactive<ScreenImportFormState>({
  mode: 'CREATE',
  targetScreenId: '',
  screenName: '',
  screenCode: '',
  description: '',
  rawJson: '',
});

const formRules: FormRules<ScreenImportFormState> = {
  rawJson: [{ required: true, message: '请上传或粘贴脱敏大屏 JSON 内容', trigger: 'blur' }],
  targetScreenId: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (form.mode === 'OVERWRITE_DRAFT' && !value?.trim()) {
          callback(new Error('请选择要覆盖草稿的目标大屏'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
};

function resetState(): void {
  submitError.value = '';
  form.mode = props.canCreate ? 'CREATE' : 'OVERWRITE_DRAFT';
  form.targetScreenId = '';
  form.screenName = '';
  form.screenCode = '';
  form.description = '';
  form.rawJson = '';
  formRef.value?.clearValidate();
}

function handleFileSelect(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const content = typeof reader.result === 'string' ? reader.result : '';
    form.rawJson = content;
    try {
      const parsed = parseImportedScreenJson(content);
      if (!form.screenName && parsed.screenName) {
        form.screenName = parsed.screenName;
      }
      if (!form.screenCode && parsed.screenCode) {
        form.screenCode = parsed.screenCode;
      }
      if (!form.description && parsed.description) {
        form.description = parsed.description;
      }
      submitError.value = '';
    } catch (err) {
      submitError.value = err instanceof Error ? err.message : '导入 JSON 格式不正确';
    }
  };
  reader.readAsText(file, 'utf-8');
  if (input) {
    input.value = '';
  }
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  try {
    const parsed = parseImportedScreenJson(form.rawJson);
    const resolvedName = form.screenName.trim() || parsed.screenName?.trim();
    const resolvedCode = form.screenCode.trim() || parsed.screenCode?.trim();
    if (form.mode === 'CREATE' && (!resolvedName || !resolvedCode)) {
      submitError.value = '新建导入时请填写大屏名称与租户内唯一编码';
      return false;
    }

    const detail = await importScreen({
      format: parsed.format || 'ateng-solid-screen',
      mode: form.mode,
      targetScreenId: form.mode === 'OVERWRITE_DRAFT' ? form.targetScreenId.trim() : undefined,
      screenName: resolvedName,
      screenCode: form.mode === 'CREATE' ? resolvedCode : undefined,
      description: form.description.trim() || parsed.description || undefined,
      schema: parsed.schema,
    });
    ElMessage.success(
      form.mode === 'CREATE'
        ? `已导入新建大屏【${detail.screenName}】`
        : `已覆盖大屏【${detail.screenName}】草稿`,
    );
    emit('imported', detail);
    return true;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(
      error,
      '导入大屏失败，请确认 JSON 符合 ScreenSchema v1 且指标合法',
    );
    return false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetState();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="导入大屏 JSON"
    width="620px"
    confirm-text="确认导入"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetState"
  >
    <div data-testid="screen-import-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="screen-import-error" />

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="96px"
      >
        <el-form-item label="导入模式">
          <el-radio-group v-model="form.mode">
            <el-radio-button v-if="canCreate" value="CREATE">新建大屏草稿</el-radio-button>
            <el-radio-button v-if="canDesign" value="OVERWRITE_DRAFT">
              覆盖已有草稿
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item
          v-if="form.mode === 'OVERWRITE_DRAFT'"
          label="目标大屏"
          prop="targetScreenId"
        >
          <el-select
            v-model="form.targetScreenId"
            filterable
            placeholder="请选择要覆盖草稿的大屏"
            class="w-full"
          >
            <el-option
              v-for="item in screenOptions"
              :key="item.id"
              :label="`${item.screenName} (${item.screenCode})`"
              :value="item.id"
            />
          </el-select>
        </el-form-item>

        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="大屏名称">
            <el-input
              v-model="form.screenName"
              maxlength="120"
              clearable
              placeholder="默认读取 JSON 内名称"
            />
          </el-form-item>

          <el-form-item v-if="form.mode === 'CREATE'" label="大屏编码">
            <el-input
              v-model="form.screenCode"
              maxlength="64"
              clearable
              class="font-mono-data"
              placeholder="新建时需确保租户内唯一"
            />
          </el-form-item>
        </div>

        <el-form-item label="选择文件">
          <input
            data-testid="screen-import-file-input"
            type="file"
            accept=".json,application/json"
            class="text-xs text-ink-secondary"
            @change="handleFileSelect"
          />
        </el-form-item>

        <el-form-item label="画布 JSON" prop="rawJson">
          <el-input
            v-model="form.rawJson"
            data-testid="screen-import-json-input"
            type="textarea"
            :rows="7"
            class="font-mono-data"
            placeholder="粘贴导出的脱敏大屏 JSON 内容（含 format 与 ScreenSchema v1）"
          />
        </el-form-item>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
