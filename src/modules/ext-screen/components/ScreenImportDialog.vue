<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Document, UploadFilled } from '@element-plus/icons-vue';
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
const fileInputRef = ref<HTMLInputElement | null>(null);
const submitError = ref<string>('');
const selectedFileName = ref<string>('');
const selectedFileSize = ref<number>(0);
const isDragOver = ref<boolean>(false);
let autoFilledFromFile: { screenName?: string; screenCode?: string; description?: string } = {};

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
  selectedFileName.value = '';
  selectedFileSize.value = 0;
  isDragOver.value = false;
  autoFilledFromFile = {};
  form.mode = props.canCreate ? 'CREATE' : 'OVERWRITE_DRAFT';
  form.targetScreenId = '';
  form.screenName = '';
  form.screenCode = '';
  form.description = '';
  form.rawJson = '';
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
  formRef.value?.clearValidate();
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerFilePicker(): void {
  fileInputRef.value?.click();
}

function clearSelectedFile(): void {
  selectedFileName.value = '';
  selectedFileSize.value = 0;
  form.rawJson = '';
  if (autoFilledFromFile.screenName && form.screenName === autoFilledFromFile.screenName) {
    form.screenName = '';
  }
  if (autoFilledFromFile.screenCode && form.screenCode === autoFilledFromFile.screenCode) {
    form.screenCode = '';
  }
  if (autoFilledFromFile.description && form.description === autoFilledFromFile.description) {
    form.description = '';
  }
  autoFilledFromFile = {};
  submitError.value = '';
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
}

function loadJsonFile(file: File): void {
  const isJsonLike =
    file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
  if (!isJsonLike) {
    submitError.value = '仅支持导入 .json 格式的大屏配置文件';
    return;
  }
  selectedFileName.value = file.name;
  selectedFileSize.value = file.size;
  const reader = new FileReader();
  reader.onload = () => {
    const content = typeof reader.result === 'string' ? reader.result : '';
    form.rawJson = content;
    try {
      const parsed = parseImportedScreenJson(content);
      autoFilledFromFile = {};
      if (!form.screenName && parsed.screenName) {
        form.screenName = parsed.screenName;
        autoFilledFromFile.screenName = parsed.screenName;
      }
      if (!form.screenCode && parsed.screenCode) {
        form.screenCode = parsed.screenCode;
        autoFilledFromFile.screenCode = parsed.screenCode;
      }
      if (!form.description && parsed.description) {
        form.description = parsed.description;
        autoFilledFromFile.description = parsed.description;
      }
      submitError.value = '';
    } catch (err) {
      submitError.value = err instanceof Error ? err.message : '导入 JSON 格式不正确';
    }
  };
  reader.readAsText(file, 'utf-8');
}

function handleFileSelect(event: Event): void {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) {
    return;
  }
  loadJsonFile(file);
  if (input) {
    input.value = '';
  }
}

function handleFileDrop(event: DragEvent): void {
  isDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    loadJsonFile(file);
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
            ref="fileInputRef"
            data-testid="screen-import-file-input"
            type="file"
            accept=".json,application/json"
            class="sr-only"
            @change="handleFileSelect"
          />

          <div
            role="button"
            tabindex="0"
            data-testid="screen-import-dropzone"
            class="box-border flex w-full cursor-pointer flex-col justify-center rounded-[var(--solid-radius-md)] border border-dashed px-4 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--solid-primary)]"
            :class="
              isDragOver
                ? 'border-[var(--solid-primary)] bg-[var(--solid-primary-soft)]'
                : 'border-border bg-surface-subtle hover:border-[var(--solid-primary)]'
            "
            @click="triggerFilePicker"
            @keydown.enter.prevent="triggerFilePicker"
            @keydown.space.prevent="triggerFilePicker"
            @dragover.prevent="isDragOver = true"
            @dragleave.prevent="isDragOver = false"
            @drop.prevent="handleFileDrop"
          >
            <div
              v-if="selectedFileName"
              class="flex items-center justify-between gap-3"
              @click.stop
            >
              <div class="flex min-w-0 items-center gap-2.5">
                <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--solid-radius-sm)] bg-[var(--solid-primary-soft)] text-brand">
                  <el-icon :size="16"><Document /></el-icon>
                </span>
                <div class="min-w-0">
                  <div class="truncate font-mono-data text-xs font-medium text-ink">
                    {{ selectedFileName }}
                  </div>
                  <div class="text-[11px] text-ink-muted">
                    {{ formatFileSize(selectedFileSize) }} · 已载入下方 JSON 编辑区
                  </div>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <el-button size="small" link type="primary" @click="triggerFilePicker">
                  重新选择
                </el-button>
                <el-button size="small" link type="info" @click="clearSelectedFile">
                  清空
                </el-button>
              </div>
            </div>

            <div v-else class="flex items-center gap-3">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] bg-[var(--solid-primary-soft)] text-brand">
                <el-icon :size="18"><UploadFilled /></el-icon>
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-medium text-ink">
                  点击选择或拖拽 <span class="font-mono-data text-brand">.json</span> 文件到此处
                </div>
                <div class="text-[11px] text-ink-muted">
                  支持导入导出的脱敏大屏 JSON，也可直接在下方粘贴文本
                </div>
              </div>
              <el-button size="small" plain @click.stop="triggerFilePicker">浏览文件</el-button>
            </div>
          </div>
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
