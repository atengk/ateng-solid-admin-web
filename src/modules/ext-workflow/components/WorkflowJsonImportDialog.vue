<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
} from 'element-plus';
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
    }
  },
);

function handleFilePick(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) {
    return;
  }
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
  input.value = '';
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
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label class="text-xs text-ink-secondary" for="wf-json-import-file">
          选择 .json 文件或直接粘贴定义 JSON（导入前自动执行服务端强校验）
        </label>
        <input
          id="wf-json-import-file"
          type="file"
          accept=".json,application/json"
          class="text-xs"
          @change="handleFilePick"
        />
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
