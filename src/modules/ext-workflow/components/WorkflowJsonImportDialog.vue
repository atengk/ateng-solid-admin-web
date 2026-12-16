<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
} from 'element-plus';
import { Document, UploadFilled } from '@element-plus/icons-vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import { saveDefinitionDraft, validateDefinition } from '../api/workflow';
import type { WorkflowValidationIssueVO } from '../api/types';
import { parseImportedDefinitionJson } from '../workflowHelper';

/**
 * 标准定义 JSON 导入弹窗：前置调用服务端 POST /definitions/validate 干跑强校验，通过后方可落库草稿。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowJsonImportDialog' });

const props = defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'imported', processKey: string): void;
}>();

const rawJson = ref('');
const overrideKey = ref('');
const overrideName = ref('');
const checking = ref(false);
const saving = ref(false);
const parseError = ref('');
const validationIssues = ref<WorkflowValidationIssueVO[]>([]);
const validatedOk = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const selectedFileName = ref('');
const selectedFileSize = ref(0);
const isDragOver = ref(false);

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resetFileSelection(clearText = false): void {
  selectedFileName.value = '';
  selectedFileSize.value = 0;
  isDragOver.value = false;
  if (fileInputRef.value) {
    fileInputRef.value.value = '';
  }
  if (clearText) {
    rawJson.value = '';
    parseError.value = '';
    validationIssues.value = [];
    validatedOk.value = false;
  }
}

watch(
  () => props.modelValue,
  visible => {
    if (visible) {
      rawJson.value = '';
      overrideKey.value = '';
      overrideName.value = '';
      parseError.value = '';
      validationIssues.value = [];
      validatedOk.value = false;
      resetFileSelection(false);
    }
  },
);

function triggerFilePicker(): void {
  fileInputRef.value?.click();
}

function loadJsonFile(file: File): void {
  const isJsonLike =
    file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
  if (!isJsonLike) {
    parseError.value = '仅支持导入 .json 格式的流程定义文件';
    return;
  }
  selectedFileName.value = file.name;
  selectedFileSize.value = file.size;
  const reader = new FileReader();
  reader.onload = () => {
    rawJson.value = String(reader.result ?? '');
    validatedOk.value = false;
    validationIssues.value = [];
    parseError.value = '';
    try {
      const parsed = parseImportedDefinitionJson(rawJson.value);
      if (parsed.processKey && !overrideKey.value) {
        overrideKey.value = parsed.processKey;
      }
      if (parsed.name && !overrideName.value) {
        overrideName.value = parsed.name;
      }
    } catch (err) {
      parseError.value = err instanceof Error ? err.message : '解析失败';
    }
  };
  reader.readAsText(file, 'utf-8');
}

function handleFilePick(event: Event): void {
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

async function runDryValidation(): Promise<boolean> {
  parseError.value = '';
  validationIssues.value = [];
  validatedOk.value = false;
  let parsed;
  try {
    parsed = parseImportedDefinitionJson(rawJson.value);
  } catch (err) {
    parseError.value = err instanceof Error ? err.message : 'JSON 解析失败';
    return false;
  }

  checking.value = true;
  try {
    const res = await validateDefinition({
      processKey: overrideKey.value.trim() || parsed.processKey || undefined,
      graph: parsed.graph,
      formSchema: parsed.formSchema,
      fieldPermissions: parsed.fieldPermissions,
      policy: parsed.policy,
    });
    validationIssues.value = res.issues ?? [];
    validatedOk.value = res.valid;
    if (res.valid) {
      ElMessage.success('服务端干跑校验通过，可保存草稿');
    }
    return res.valid;
  } catch (error) {
    parseError.value = resolveContextualErrorMessage(error, '调用服务端校验接口失败');
    return false;
  } finally {
    checking.value = false;
  }
}

async function handleImportSave(): Promise<void> {
  if (saving.value) {
    return;
  }
  const ok = await runDryValidation();
  if (!ok) {
    return;
  }
  const parsed = parseImportedDefinitionJson(rawJson.value);
  const processKey = (overrideKey.value.trim() || parsed.processKey).trim();
  const name = (overrideName.value.trim() || parsed.name).trim();
  if (!processKey) {
    ElMessage.warning('请填写流程编码（processKey）');
    return;
  }
  if (!name) {
    ElMessage.warning('请填写流程名称');
    return;
  }

  saving.value = true;
  try {
    await saveDefinitionDraft({
      processKey,
      name,
      category: parsed.category,
      graph: parsed.graph,
      formSchema: parsed.formSchema,
      fieldPermissions: parsed.fieldPermissions,
      policy: parsed.policy,
    });
    ElMessage.success(`已导入并保存草稿「${name}」`);
    emit('update:modelValue', false);
    emit('imported', processKey);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '保存导入草稿失败'));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="导入标准流程定义 JSON"
    width="720px"
    destroy-on-close
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <div class="space-y-3">
      <input
        id="wf-json-import-file"
        ref="fileInputRef"
        data-testid="wf-json-import-file-input"
        type="file"
        accept=".json,application/json"
        class="sr-only"
        @change="handleFilePick"
      />

      <div
        role="button"
        tabindex="0"
        data-testid="wf-json-import-dropzone"
        class="box-border flex w-full cursor-pointer flex-col justify-center rounded-[var(--solid-radius-md)] border border-dashed px-4 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--solid-primary)]"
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
            <el-button size="small" link type="info" @click="resetFileSelection(true)">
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
              也可直接在下方粘贴标准定义 JSON（导入前自动执行服务端强校验）
            </div>
          </div>
          <el-button size="small" plain @click.stop="triggerFilePicker">选择文件</el-button>
        </div>
      </div>

      <el-form label-position="top">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <el-form-item label="覆盖流程编码（可选）">
            <el-input v-model="overrideKey" placeholder="留空则使用 JSON 内 processKey" />
          </el-form-item>
          <el-form-item label="覆盖流程名称（可选）">
            <el-input v-model="overrideName" placeholder="留空则使用 JSON 内 name" />
          </el-form-item>
        </div>
        <el-form-item label="标准定义 JSON 内容" required>
          <el-input
            v-model="rawJson"
            type="textarea"
            :rows="10"
            class="font-mono text-xs"
            placeholder='{"processKey":"leave_01","name":"请假审批","graph":{...},"formSchema":{"widgets":[...]}}'
            @input="validatedOk = false"
          />
        </el-form-item>
      </el-form>

      <el-alert v-if="parseError" type="error" :title="parseError" :closable="false" show-icon />
      <el-alert
        v-else-if="validatedOk"
        type="success"
        title="校验通过：流程图、14+3 规范表单白名单与权限矩阵均合法"
        :closable="false"
        show-icon
      />
      <div v-if="validationIssues.length > 0" class="wf-issue-list">
        <div class="mb-1 text-xs font-semibold text-ink-primary">
          校验诊断问题（{{ validationIssues.length }}）
        </div>
        <ul class="m-0 list-disc pl-5 text-xs text-ink-regular space-y-1">
          <li v-for="(issue, idx) in validationIssues" :key="`${issue.path}-${idx}`">
            <span v-if="issue.path" class="font-mono font-semibold">[{{ issue.path }}]</span>
            {{ issue.message }}
          </li>
        </ul>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-2">
        <el-button @click="emit('update:modelValue', false)">取消</el-button>
        <el-button plain :loading="checking" :disabled="!rawJson.trim()" @click="runDryValidation">
          干跑校验
        </el-button>
        <el-button
          type="primary"
          :loading="saving"
          :disabled="!rawJson.trim()"
          @click="handleImportSave"
        >
          校验并保存草稿
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.wf-issue-list {
  max-height: 160px;
  overflow-y: auto;
  padding: 10px 12px;
  border: 1px solid var(--solid-danger-border);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-danger-soft);
}
</style>
