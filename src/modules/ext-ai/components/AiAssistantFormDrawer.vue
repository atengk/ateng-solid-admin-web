<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import { getDeptOptions, type DeptTreeVO } from '@/api/system/dept';
import { getRoleOptions, type RoleOptionVO } from '@/api/system/role';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import { AI_VISIBILITY_SCOPE_OPTIONS, resolveAiErrorMessage } from '../aiHelper';
import {
  createAiAssistant,
  getAiAssistantDetail,
  getAiKbOptions,
  getAiModelOptions,
  getAiPromptOptions,
  updateAiAssistant,
  type AiKbOptionVO,
  type AiModelOptionVO,
  type AiPromptLabel,
  type AiPromptOptionVO,
  type AiVisibilityScope,
} from '../api/ai';

/**
 * 企业 AI 助手配置抽屉：
 * 保护内置 `default` 助手编码不可篡改；可见范围切为非 `PRIVATE` 时实时禁用并剔除私有知识库绑定（对齐 123017）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiAssistantFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit';
  /** 编辑目标助手主键。 */
  assistantId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loading = ref<boolean>(false);
const submitting = ref<boolean>(false);
const submitError = ref<string>('');
const isBuiltIn = ref<boolean>(false);

const chatModels = ref<AiModelOptionVO[]>([]);
const rerankModels = ref<AiModelOptionVO[]>([]);
const promptOptions = ref<AiPromptOptionVO[]>([]);
const kbOptions = ref<AiKbOptionVO[]>([]);
const deptOptions = ref<Array<{ id: string; label: string }>>([]);
const roleOptions = ref<RoleOptionVO[]>([]);

const form = reactive<{
  assistantCode: string;
  assistantName: string;
  description: string;
  chatModelId: string;
  promptCode: string;
  promptVersionLabel: AiPromptLabel;
  systemPromptOverride: string;
  kbIds: string[];
  rerankModelId: string;
  topK: number;
  rerankTopN: number;
  minScore: number;
  temperature: number;
  maxOutputTokens: number | undefined;
  historyTurns: number;
  openingMessage: string;
  suggestedQuestionsText: string;
  visibilityScope: AiVisibilityScope;
  visibilityDeptIds: string[];
  visibilityRoleIds: string[];
  sort: number;
  enabled: boolean;
}>({
  assistantCode: '',
  assistantName: '',
  description: '',
  chatModelId: '',
  promptCode: '',
  promptVersionLabel: 'PROD',
  systemPromptOverride: '',
  kbIds: [],
  rerankModelId: '',
  topK: 5,
  rerankTopN: 5,
  minScore: 0.35,
  temperature: 0.7,
  maxOutputTokens: undefined,
  historyTurns: 6,
  openingMessage: '',
  suggestedQuestionsText: '',
  visibilityScope: 'ALL_TENANT',
  visibilityDeptIds: [],
  visibilityRoleIds: [],
  sort: 0,
  enabled: true,
});

const rules = computed<FormRules>(() => ({
  assistantCode:
    props.mode === 'create'
      ? [{ required: true, message: '请输入助手编码', trigger: 'blur' }]
      : [],
  assistantName: [{ required: true, message: '请输入助手名称', trigger: 'blur' }],
}));

function isKbOptionDisabled(kb: AiKbOptionVO): boolean {
  return form.visibilityScope !== 'PRIVATE' && kb.visibilityScope === 'PRIVATE';
}

function prunePrivateKbsIfNeeded(): void {
  if (form.visibilityScope === 'PRIVATE' || form.kbIds.length === 0) {
    return;
  }
  const privateIds = new Set(
    kbOptions.value.filter(kb => kb.visibilityScope === 'PRIVATE').map(kb => kb.id),
  );
  const filtered = form.kbIds.filter(id => !privateIds.has(id));
  if (filtered.length !== form.kbIds.length) {
    form.kbIds = filtered;
    ElMessage.warning('非私有可见助手禁止绑定私有知识库，已自动移除私有知识库选项');
  }
}

function flattenDeptTree(nodes: DeptTreeVO[], prefix = ''): Array<{ id: string; label: string }> {
  const result: Array<{ id: string; label: string }> = [];
  for (const node of nodes) {
    const label = prefix ? `${prefix} / ${node.deptName}` : node.deptName;
    result.push({ id: node.id, label });
    if (Array.isArray(node.children) && node.children.length > 0) {
      result.push(...flattenDeptTree(node.children, label));
    }
  }
  return result;
}

function resetForm(): void {
  submitError.value = '';
  isBuiltIn.value = false;
  form.assistantCode = '';
  form.assistantName = '';
  form.description = '';
  form.chatModelId = '';
  form.promptCode = '';
  form.promptVersionLabel = 'PROD';
  form.systemPromptOverride = '';
  form.kbIds = [];
  form.rerankModelId = '';
  form.topK = 5;
  form.rerankTopN = 5;
  form.minScore = 0.35;
  form.temperature = 0.7;
  form.maxOutputTokens = undefined;
  form.historyTurns = 6;
  form.openingMessage = '';
  form.suggestedQuestionsText = '';
  form.visibilityScope = 'ALL_TENANT';
  form.visibilityDeptIds = [];
  form.visibilityRoleIds = [];
  form.sort = 0;
  form.enabled = true;
}

async function loadData(): Promise<void> {
  loading.value = true;
  submitError.value = '';
  try {
    const [chatRes, rerankRes, promptRes, kbRes, deptRes, roleRes] = await Promise.allSettled([
      getAiModelOptions('CHAT'),
      getAiModelOptions('RERANK'),
      getAiPromptOptions(),
      getAiKbOptions(),
      getDeptOptions(),
      getRoleOptions(),
    ]);
    chatModels.value = chatRes.status === 'fulfilled' ? chatRes.value : [];
    rerankModels.value = rerankRes.status === 'fulfilled' ? rerankRes.value : [];
    promptOptions.value = promptRes.status === 'fulfilled' ? promptRes.value : [];
    kbOptions.value = kbRes.status === 'fulfilled' ? kbRes.value : [];
    deptOptions.value = deptRes.status === 'fulfilled' ? flattenDeptTree(deptRes.value) : [];
    roleOptions.value = roleRes.status === 'fulfilled' ? roleRes.value : [];

    if (props.mode === 'edit' && props.assistantId) {
      const detail = await getAiAssistantDetail(props.assistantId);
      isBuiltIn.value = detail.builtIn;
      form.assistantCode = detail.assistantCode;
      form.assistantName = detail.assistantName;
      form.description = detail.description ?? '';
      form.chatModelId = detail.chatModelId ?? '';
      form.promptCode = detail.promptCode ?? '';
      form.promptVersionLabel = detail.promptVersionLabel ?? 'PROD';
      form.systemPromptOverride = detail.systemPromptOverride ?? '';
      form.kbIds = [...(detail.kbIds ?? [])];
      form.rerankModelId = detail.rerankModelId ?? '';
      form.topK = detail.topK;
      form.rerankTopN = detail.rerankTopN;
      form.minScore = Number(detail.minScore ?? 0.35);
      form.temperature = Number(detail.temperature ?? 0.7);
      form.maxOutputTokens = detail.maxOutputTokens ?? undefined;
      form.historyTurns = detail.historyTurns;
      form.openingMessage = detail.openingMessage ?? '';
      form.suggestedQuestionsText = (detail.suggestedQuestions ?? []).join('\n');
      form.visibilityScope = detail.visibilityScope;
      form.visibilityDeptIds = [...(detail.visibilityDeptIds ?? [])];
      form.visibilityRoleIds = [...(detail.visibilityRoleIds ?? [])];
      form.sort = detail.sort;
      form.enabled = detail.status === 0;
    }
  } catch (error) {
    submitError.value = resolveAiErrorMessage(error, '加载企业助手详情失败');
  } finally {
    loading.value = false;
    await nextTick();
    formRef.value?.clearValidate();
  }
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

  const hasPrivateViolation =
    form.visibilityScope !== 'PRIVATE' &&
    form.kbIds.some(
      id => kbOptions.value.find(kb => kb.id === id)?.visibilityScope === 'PRIVATE',
    );
  if (hasPrivateViolation) {
    submitError.value = '非私有可见的助手严禁绑定个人私有知识库';
    return;
  }

  const suggestedQuestions = form.suggestedQuestionsText
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  submitting.value = true;
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      await createAiAssistant({
        assistantCode: form.assistantCode.trim(),
        assistantName: form.assistantName.trim(),
        description: form.description.trim() || undefined,
        chatModelId: form.chatModelId || null,
        promptCode: form.promptCode || null,
        promptVersionLabel: form.promptVersionLabel,
        systemPromptOverride: form.systemPromptOverride || undefined,
        kbIds: form.kbIds,
        rerankModelId: form.rerankModelId || null,
        topK: form.topK,
        rerankTopN: form.rerankTopN,
        minScore: form.minScore,
        temperature: form.temperature,
        maxOutputTokens: form.maxOutputTokens ?? null,
        historyTurns: form.historyTurns,
        openingMessage: form.openingMessage.trim() || undefined,
        suggestedQuestions,
        visibilityScope: form.visibilityScope,
        visibilityDeptIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityDeptIds : [],
        visibilityRoleIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityRoleIds : [],
        sort: form.sort,
        status: form.enabled ? 0 : 1,
      });
      ElMessage.success('已创建企业助手');
    } else if (props.assistantId) {
      await updateAiAssistant(props.assistantId, {
        assistantCode: isBuiltIn.value ? undefined : form.assistantCode.trim(),
        assistantName: form.assistantName.trim(),
        description: form.description.trim() || undefined,
        chatModelId: form.chatModelId || null,
        clearChatModel: !form.chatModelId,
        promptCode: form.promptCode || null,
        clearPromptCode: !form.promptCode,
        promptVersionLabel: form.promptVersionLabel,
        systemPromptOverride: form.systemPromptOverride,
        kbIds: form.kbIds,
        rerankModelId: form.rerankModelId || null,
        clearRerankModel: !form.rerankModelId,
        topK: form.topK,
        rerankTopN: form.rerankTopN,
        minScore: form.minScore,
        temperature: form.temperature,
        maxOutputTokens: form.maxOutputTokens ?? null,
        clearMaxOutputTokens: form.maxOutputTokens === undefined,
        historyTurns: form.historyTurns,
        openingMessage: form.openingMessage.trim(),
        suggestedQuestions,
        visibilityScope: form.visibilityScope,
        visibilityDeptIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityDeptIds : [],
        visibilityRoleIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityRoleIds : [],
        sort: form.sort,
        status: form.enabled ? 0 : 1,
      });
      ElMessage.success('已保存企业助手配置');
    }
    visible.value = false;
    emit('saved');
  } catch (error) {
    const msg = resolveAiErrorMessage(error, '保存企业助手失败');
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
      resetForm();
      void nextTick(() => {
        formRef.value?.clearValidate();
      });
      void loadData();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="mode === 'create' ? '新建企业助手' : '编辑企业助手'"
    size="640px"
    :confirm-loading="submitting"
    @confirm="handleSubmit"
  >
    <div v-loading="loading" data-testid="ai-assistant-drawer" class="flex flex-col gap-3">
      <el-alert
        v-if="isBuiltIn"
        type="info"
        show-icon
        :closable="false"
        title="系统内置通用助手（default）不可删除或修改编码。"
      />
      <FormErrorBanner :message="submitError" />
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-width="124px"
      >
        <el-form-item label="助手编码" prop="assistantCode">
          <el-input
            v-model="form.assistantCode"
            maxlength="64"
            placeholder="例如：finance_copilot"
            :disabled="isBuiltIn || mode === 'edit'"
          />
        </el-form-item>
        <el-form-item label="助手名称" prop="assistantName">
          <el-input v-model="form.assistantName" maxlength="120" placeholder="请输入助手名称" />
        </el-form-item>
        <el-form-item label="可见范围">
          <el-select
            v-model="form.visibilityScope"
            class="w-full"
            @change="prunePrivateKbsIfNeeded"
          >
            <el-option
              v-for="opt in AI_VISIBILITY_SCOPE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <template v-if="form.visibilityScope === 'SPECIFIED_DEPT_ROLE'">
          <el-form-item label="授权部门">
            <el-select v-model="form.visibilityDeptIds" multiple filterable class="w-full">
              <el-option v-for="d in deptOptions" :key="d.id" :label="d.label" :value="d.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="授权角色">
            <el-select v-model="form.visibilityRoleIds" multiple filterable class="w-full">
              <el-option v-for="r in roleOptions" :key="r.id" :label="r.roleName" :value="r.id" />
            </el-select>
          </el-form-item>
        </template>
        <el-form-item label="默认对话模型">
          <el-select v-model="form.chatModelId" clearable filterable class="w-full" placeholder="可选，留空跟随租户默认">
            <el-option v-for="m in chatModels" :key="m.id" :label="m.modelName" :value="m.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="关联提示词">
          <div class="flex w-full gap-2">
            <el-select v-model="form.promptCode" clearable filterable class="flex-1" placeholder="可选版本化提示词编码">
              <el-option
                v-for="p in promptOptions"
                :key="p.promptCode"
                :label="`${p.promptName} (${p.promptCode})`"
                :value="p.promptCode"
              />
            </el-select>
            <el-select v-model="form.promptVersionLabel" class="w-28">
              <el-option label="PROD" value="PROD" />
              <el-option label="CANARY" value="CANARY" />
            </el-select>
          </div>
        </el-form-item>
        <el-form-item label="绑定知识库">
          <el-select
            v-model="form.kbIds"
            multiple
            filterable
            class="w-full"
            placeholder="支持跨维度异构知识库多选"
          >
            <el-option
              v-for="kb in kbOptions"
              :key="kb.id"
              :label="`${kb.kbName} · ${kb.retrievalMode}${kb.embeddingDimension > 0 ? ` ${kb.embeddingDimension}维` : ''}${kb.visibilityScope === 'PRIVATE' ? ' [私有]' : ''}`"
              :value="kb.id"
              :disabled="isKbOptionDisabled(kb)"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="统一重排模型">
          <el-select v-model="form.rerankModelId" clearable filterable class="w-full" placeholder="可选 RERANK 模型">
            <el-option v-for="m in rerankModels" :key="m.id" :label="m.modelName" :value="m.id" />
          </el-select>
        </el-form-item>
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="召回 TopK">
            <el-input-number v-model="form.topK" :min="1" :max="20" class="w-full" />
          </el-form-item>
          <el-form-item label="精排 TopN">
            <el-input-number v-model="form.rerankTopN" :min="1" :max="20" class="w-full" />
          </el-form-item>
          <el-form-item label="最低得分">
            <el-input-number v-model="form.minScore" :min="0" :max="1" :step="0.05" :precision="2" class="w-full" />
          </el-form-item>
          <el-form-item label="采样温度">
            <el-input-number v-model="form.temperature" :min="0" :max="2" :step="0.1" :precision="2" class="w-full" />
          </el-form-item>
          <el-form-item label="历史轮数">
            <el-input-number v-model="form.historyTurns" :min="0" :max="20" class="w-full" />
          </el-form-item>
          <el-form-item label="最大输出 Token">
            <el-input-number v-model="form.maxOutputTokens" :min="1" :max="128000" class="w-full" />
          </el-form-item>
        </div>
        <el-form-item label="自定义系统提示">
          <el-input v-model="form.systemPromptOverride" type="textarea" :rows="3" placeholder="未绑定提示词模板时生效" />
        </el-form-item>
        <el-form-item label="开场白">
          <el-input v-model="form.openingMessage" type="textarea" :rows="2" maxlength="1000" />
        </el-form-item>
        <el-form-item label="推荐问题">
          <el-input
            v-model="form.suggestedQuestionsText"
            type="textarea"
            :rows="3"
            placeholder="每行输入一条推荐提问"
          />
        </el-form-item>
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="显示排序">
            <el-input-number v-model="form.sort" :min="0" :max="9999" class="w-full" />
          </el-form-item>
          <el-form-item label="启用状态">
            <el-switch v-model="form.enabled" />
          </el-form-item>
        </div>
        <el-form-item label="说明描述">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
