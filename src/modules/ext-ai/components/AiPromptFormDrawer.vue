<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_PROMPT_LABEL_OPTIONS,
  isPlatformNonObserving,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  createAiPrompt,
  updateAiPrompt,
  type AiPromptLabel,
  type AiPromptVersionVO,
} from '../api/ai';

/**
 * 版本化提示词新建 / 追加版本 / 编辑草稿抽屉。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiPromptFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 模式：新建或编辑既有版本。 */
  mode: 'create' | 'edit';
  /** 编辑目标版本详情（可选）。 */
  targetVersion?: AiPromptVersionVO | null;
  /** 追加新版本时的预填编码。 */
  presetCode?: string;
  /** 追加新版本时的预填名称。 */
  presetName?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const tenantStore = useTenantStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const canSetPlatformShared = computed<boolean>(() =>
  isPlatformNonObserving(tenantStore.ownerTenantId, tenantStore.activeTenantId),
);

const formRef = ref<FormInstance>();
const submitting = ref<boolean>(false);
const submitError = ref<string>('');

const form = reactive<{
  promptCode: string;
  promptName: string;
  category: string;
  label: AiPromptLabel;
  content: string;
  platformShared: boolean;
  enabled: boolean;
  remark: string;
}>({
  promptCode: '',
  promptName: '',
  category: '',
  label: 'DRAFT',
  content: '',
  platformShared: false,
  enabled: true,
  remark: '',
});

const rules: FormRules = {
  promptCode: [{ required: true, message: '请输入提示词编码', trigger: 'blur' }],
  promptName: [{ required: true, message: '请输入提示词名称', trigger: 'blur' }],
  content: [{ required: true, message: '请输入提示词模板正文', trigger: 'blur' }],
};

function initForm(): void {
  submitError.value = '';
  if (props.mode === 'edit' && props.targetVersion) {
    form.promptCode = props.targetVersion.promptCode;
    form.promptName = props.targetVersion.promptName;
    form.category = props.targetVersion.category ?? '';
    form.label = props.targetVersion.label;
    form.content = props.targetVersion.content;
    form.platformShared = props.targetVersion.platformShared;
    form.enabled = props.targetVersion.enabled;
    form.remark = props.targetVersion.remark ?? '';
    return;
  }
  form.promptCode = props.presetCode ?? '';
  form.promptName = props.presetName ?? '';
  form.category = '';
  form.label = 'DRAFT';
  form.content = '';
  form.platformShared = false;
  form.enabled = true;
  form.remark = '';
}

async function handleSubmit(): Promise<void> {
  if (!formRef.value) {
    return;
  }
  try {
    await formRef.value.validate();
  } catch {
    return;
  }

  submitting.value = true;
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      await createAiPrompt({
        promptCode: form.promptCode.trim(),
        promptName: form.promptName.trim(),
        category: form.category.trim() || undefined,
        label: form.label,
        content: form.content,
        platformShared: canSetPlatformShared.value ? form.platformShared : false,
        enabled: form.enabled,
        remark: form.remark.trim() || undefined,
      });
      ElMessage.success('已保存提示词版本');
    } else if (props.targetVersion) {
      await updateAiPrompt(props.targetVersion.id, {
        promptName: form.promptName.trim(),
        category: form.category.trim() || undefined,
        content: form.content,
        enabled: form.enabled,
        remark: form.remark.trim() || undefined,
      });
      ElMessage.success('已更新提示词版本');
    }
    visible.value = false;
    emit('saved');
  } catch (error) {
    const msg = resolveAiErrorMessage(error, '保存提示词失败');
    submitError.value = msg;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(msg);
    }
  } finally {
    submitting.value = false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      initForm();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="mode === 'create' ? '新建 / 追加提示词版本' : `编辑提示词 v${targetVersion?.versionNo ?? 1}`"
    size="600px"
    :confirm-loading="submitting"
    @confirm="handleSubmit"
  >
    <div class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" />
      <el-form ref="formRef" :model="form" :rules="rules" label-width="106px">
        <el-form-item label="提示词编码" prop="promptCode">
          <el-input
            v-model="form.promptCode"
            maxlength="64"
            placeholder="例如：enterprise_rag_qa"
            :disabled="mode === 'edit' || Boolean(presetCode)"
          />
        </el-form-item>
        <el-form-item label="提示词名称" prop="promptName">
          <el-input v-model="form.promptName" maxlength="120" placeholder="请输入名称" />
        </el-form-item>
        <el-form-item label="业务分类">
          <el-input v-model="form.category" maxlength="64" placeholder="例如：知识库问答" />
        </el-form-item>
        <el-form-item v-if="mode === 'create'" label="初始阶段">
          <el-select v-model="form.label" class="w-48">
            <el-option
              v-for="opt in AI_PROMPT_LABEL_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="模板正文" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="10"
            placeholder="支持 {{variable}} 占位符"
          />
        </el-form-item>
        <el-form-item v-if="mode === 'create' && canSetPlatformShared" label="平台共享">
          <el-switch v-model="form.platformShared" />
        </el-form-item>
        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item label="版本备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
      </el-form>
      <div class="flex justify-end">
        <el-button @click="visible = false">取消</el-button>
      </div>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
