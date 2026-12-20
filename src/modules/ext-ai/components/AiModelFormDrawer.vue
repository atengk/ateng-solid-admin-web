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
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_MODEL_TYPE_OPTIONS,
  AI_PROVIDER_CODE_OPTIONS,
  AI_RERANK_PROTOCOL_OPTIONS,
  isMaskedApiKeySentinel,
  isPlatformNonObserving,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  createAiModel,
  getAiModelDetail,
  updateAiModel,
  type AiModelType,
  type AiProviderCode,
  type AiRerankProtocol,
} from '../api/ai';

/**
 * AI 模型新建与编辑抽屉：
 * 严格遵循只写不回显掩码契约——编辑态 `apiKey` 默认留空，未修改或命中掩码哨兵绝不回传以保留原密文；
 * 抽屉内不提供针对未保存 URL 的裸探活按钮。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiModelFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit';
  /** 编辑目标模型主键。 */
  modelId?: string;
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
const loading = ref<boolean>(false);
const submitting = ref<boolean>(false);
const submitError = ref<string>('');
const savedApiKeyMasked = ref<string>('');
const savedCustomHeaderKeys = ref<string[]>([]);
const removeHeaderKeys = ref<string[]>([]);
const clearCustomHeaders = ref<boolean>(false);
const customHeadersDraft = ref<string>('');

const form = reactive<{
  modelCode: string;
  modelName: string;
  modelType: AiModelType;
  providerCode: AiProviderCode;
  baseUrl: string;
  modelIdentifier: string;
  apiKey: string;
  embeddingDimension: number | undefined;
  rerankProtocol: AiRerankProtocol;
  maxContextTokens: number;
  supportsReasoning: boolean;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  timeoutSeconds: number;
  platformShared: boolean;
  enabled: boolean;
  remark: string;
}>({
  modelCode: '',
  modelName: '',
  modelType: 'CHAT',
  providerCode: 'OPENAI_COMPATIBLE',
  baseUrl: '',
  modelIdentifier: '',
  apiKey: '',
  embeddingDimension: 1024,
  rerankProtocol: 'AUTO',
  maxContextTokens: 8192,
  supportsReasoning: false,
  inputPricePerMillion: 0,
  outputPricePerMillion: 0,
  timeoutSeconds: 60,
  platformShared: false,
  enabled: true,
  remark: '',
});

const rules = computed<FormRules>(() => ({
  modelCode:
    props.mode === 'create'
      ? [{ required: true, message: '请输入模型编码', trigger: 'blur' }]
      : [],
  modelName: [{ required: true, message: '请输入模型显示名称', trigger: 'blur' }],
  baseUrl: [{ required: true, message: '请输入服务基址 URL', trigger: 'blur' }],
  modelIdentifier: [{ required: true, message: '请输入上游模型标识', trigger: 'blur' }],
  apiKey:
    props.mode === 'create'
      ? [{ required: true, message: '新建模型必须填写 API Key', trigger: 'blur' }]
      : [],
}));

function resetForm(): void {
  submitError.value = '';
  savedApiKeyMasked.value = '';
  savedCustomHeaderKeys.value = [];
  removeHeaderKeys.value = [];
  clearCustomHeaders.value = false;
  customHeadersDraft.value = '';
  form.modelCode = '';
  form.modelName = '';
  form.modelType = 'CHAT';
  form.providerCode = 'OPENAI_COMPATIBLE';
  form.baseUrl = '';
  form.modelIdentifier = '';
  form.apiKey = '';
  form.embeddingDimension = 1024;
  form.rerankProtocol = 'AUTO';
  form.maxContextTokens = 8192;
  form.supportsReasoning = false;
  form.inputPricePerMillion = 0;
  form.outputPricePerMillion = 0;
  form.timeoutSeconds = 60;
  form.platformShared = false;
  form.enabled = true;
  form.remark = '';
}

function parseCustomHeadersDraft(): Record<string, string> | undefined {
  const trimmed = customHeadersDraft.value.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('附加请求头必须是合法的 JSON 对象');
  }
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (k.trim() && v !== undefined && v !== null) {
      result[k.trim()] = String(v);
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function toggleRemoveHeaderKey(key: string): void {
  if (removeHeaderKeys.value.includes(key)) {
    removeHeaderKeys.value = removeHeaderKeys.value.filter(item => item !== key);
  } else {
    removeHeaderKeys.value = [...removeHeaderKeys.value, key];
  }
}

async function loadDetailIfEdit(): Promise<void> {
  if (props.mode !== 'edit' || !props.modelId) {
    return;
  }
  loading.value = true;
  try {
    const detail = await getAiModelDetail(props.modelId);
    form.modelCode = detail.modelCode;
    form.modelName = detail.modelName;
    form.modelType = detail.modelType;
    form.providerCode = detail.providerCode;
    form.baseUrl = detail.baseUrl;
    form.modelIdentifier = detail.modelIdentifier;
    form.apiKey = '';
    savedApiKeyMasked.value = detail.apiKeyMasked ?? '';
    savedCustomHeaderKeys.value = [...(detail.customHeaderKeys ?? [])];
    form.embeddingDimension = detail.embeddingDimension ?? undefined;
    form.rerankProtocol = detail.rerankProtocol ?? 'AUTO';
    form.maxContextTokens = detail.maxContextTokens;
    form.supportsReasoning = detail.supportsReasoning;
    form.inputPricePerMillion = Number(detail.inputPricePerMillion ?? 0);
    form.outputPricePerMillion = Number(detail.outputPricePerMillion ?? 0);
    form.timeoutSeconds = detail.timeoutSeconds;
    form.platformShared = detail.platformShared;
    form.enabled = detail.enabled;
    form.remark = detail.remark ?? '';
  } catch (error) {
    submitError.value = resolveAiErrorMessage(error, '加载模型详情失败');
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

  let parsedHeaders: Record<string, string> | undefined;
  try {
    parsedHeaders = parseCustomHeadersDraft();
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : '附加请求头格式非法';
    return;
  }

  submitting.value = true;
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      await createAiModel({
        modelCode: form.modelCode.trim(),
        modelName: form.modelName.trim(),
        modelType: form.modelType,
        providerCode: form.providerCode,
        baseUrl: form.baseUrl.trim(),
        modelIdentifier: form.modelIdentifier.trim(),
        apiKey: form.apiKey.trim(),
        customHeaders: parsedHeaders,
        embeddingDimension: form.modelType === 'EMBEDDING' ? form.embeddingDimension : undefined,
        rerankProtocol: form.modelType === 'RERANK' ? form.rerankProtocol : undefined,
        maxContextTokens: form.maxContextTokens,
        supportsReasoning: form.modelType === 'CHAT' ? form.supportsReasoning : false,
        inputPricePerMillion: form.inputPricePerMillion,
        outputPricePerMillion: form.outputPricePerMillion,
        timeoutSeconds: form.timeoutSeconds,
        platformShared: canSetPlatformShared.value ? form.platformShared : false,
        enabled: form.enabled,
        remark: form.remark.trim() || undefined,
      });
      ElMessage.success('已创建 AI 模型并加密托管凭据');
    } else if (props.modelId) {
      const shouldSendKey = !isMaskedApiKeySentinel(form.apiKey, savedApiKeyMasked.value);
      await updateAiModel(props.modelId, {
        modelName: form.modelName.trim(),
        providerCode: form.providerCode,
        baseUrl: form.baseUrl.trim(),
        modelIdentifier: form.modelIdentifier.trim(),
        ...(shouldSendKey ? { apiKey: form.apiKey.trim() } : {}),
        ...(parsedHeaders ? { customHeaders: parsedHeaders } : {}),
        ...(removeHeaderKeys.value.length > 0 ? { removeHeaderKeys: removeHeaderKeys.value } : {}),
        ...(clearCustomHeaders.value ? { clearCustomHeaders: true } : {}),
        embeddingDimension: form.modelType === 'EMBEDDING' ? form.embeddingDimension : undefined,
        rerankProtocol: form.modelType === 'RERANK' ? form.rerankProtocol : undefined,
        maxContextTokens: form.maxContextTokens,
        supportsReasoning: form.modelType === 'CHAT' ? form.supportsReasoning : false,
        inputPricePerMillion: form.inputPricePerMillion,
        outputPricePerMillion: form.outputPricePerMillion,
        timeoutSeconds: form.timeoutSeconds,
        platformShared: canSetPlatformShared.value ? form.platformShared : undefined,
        enabled: form.enabled,
        remark: form.remark.trim() || undefined,
      });
      ElMessage.success('已更新 AI 模型配置');
    }
    visible.value = false;
    emit('saved');
  } catch (error) {
    const msg = resolveAiErrorMessage(error, '保存 AI 模型失败');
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
      void loadDetailIfEdit();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="mode === 'create' ? '新建 AI 模型' : '编辑 AI 模型'"
    size="620px"
    :confirm-loading="submitting"
    @confirm="handleSubmit"
  >
    <div v-loading="loading" data-testid="ai-model-drawer" class="flex flex-col gap-3">
      <el-alert
        type="info"
        show-icon
        :closable="false"
        title="API Key 与附加请求头采用只写加密托管，永不明文回显；保存后请在列表页发起受限连通性探活。"
      />
      <FormErrorBanner :message="submitError" />
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-width="132px"
      >
        <el-form-item label="模型编码" prop="modelCode">
          <el-input
            v-model="form.modelCode"
            maxlength="64"
            placeholder="例如：gpt4o_mini"
            :disabled="mode === 'edit'"
          />
        </el-form-item>
        <el-form-item label="模型名称" prop="modelName">
          <el-input v-model="form.modelName" maxlength="120" placeholder="请输入展示名称" />
        </el-form-item>
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="模型类型">
            <el-select v-model="form.modelType" class="w-full" :disabled="mode === 'edit'">
              <el-option
                v-for="opt in AI_MODEL_TYPE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="厂商协议">
            <el-select v-model="form.providerCode" class="w-full">
              <el-option
                v-for="opt in AI_PROVIDER_CODE_OPTIONS"
                :key="opt.value"
                :label="opt.label"
                :value="opt.value"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="服务基址 URL" prop="baseUrl">
          <el-input v-model="form.baseUrl" maxlength="255" placeholder="https://api.openai.com/v1" />
        </el-form-item>
        <el-form-item label="上游模型标识" prop="modelIdentifier">
          <el-input v-model="form.modelIdentifier" maxlength="128" placeholder="例如：gpt-4o-mini / bge-m3" />
        </el-form-item>
        <el-form-item label="API Key" prop="apiKey">
          <el-input
            v-model="form.apiKey"
            data-testid="ai-model-api-key-input"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="
              mode === 'edit'
                ? `留空保留原密钥${savedApiKeyMasked ? `（当前 ${savedApiKeyMasked}）` : ''}`
                : '请输入上游 API Key（入库加密）'
            "
          />
        </el-form-item>
        <el-form-item v-if="mode === 'edit' && savedCustomHeaderKeys.length > 0" label="已存附加头键">
          <div class="flex flex-wrap items-center gap-1.5">
            <el-tag
              v-for="k in savedCustomHeaderKeys"
              :key="k"
              size="small"
              :type="removeHeaderKeys.includes(k) || clearCustomHeaders ? 'danger' : 'info'"
              class="cursor-pointer"
              @click="toggleRemoveHeaderKey(k)"
            >
              {{ k }}{{ removeHeaderKeys.includes(k) ? '（将移除）' : '' }}
            </el-tag>
            <el-switch v-model="clearCustomHeaders" active-text="清空全部" class="ml-2" />
          </div>
        </el-form-item>
        <el-form-item label="附加请求头 JSON">
          <el-input
            v-model="customHeadersDraft"
            type="textarea"
            :rows="2"
            placeholder='留空不修改；示例：{"X-Workspace-Id":"ws-1"}'
          />
        </el-form-item>
        <el-form-item v-if="form.modelType === 'EMBEDDING'" label="向量维度">
          <el-input-number v-model="form.embeddingDimension" :min="16" :max="8192" class="w-48" />
        </el-form-item>
        <el-form-item v-if="form.modelType === 'RERANK'" label="重排协议">
          <el-select v-model="form.rerankProtocol" class="w-60">
            <el-option
              v-for="opt in AI_RERANK_PROTOCOL_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="上下文上限">
            <el-input-number v-model="form.maxContextTokens" :min="512" :max="2000000" :step="1024" class="w-full" />
          </el-form-item>
          <el-form-item label="请求超时 (秒)">
            <el-input-number v-model="form.timeoutSeconds" :min="5" :max="300" class="w-full" />
          </el-form-item>
          <el-form-item label="输入单价/百万">
            <el-input-number v-model="form.inputPricePerMillion" :min="0" :precision="4" :step="0.1" class="w-full" />
          </el-form-item>
          <el-form-item label="输出单价/百万">
            <el-input-number v-model="form.outputPricePerMillion" :min="0" :precision="4" :step="0.1" class="w-full" />
          </el-form-item>
        </div>
        <el-form-item v-if="form.modelType === 'CHAT'" label="支持思考链">
          <el-switch v-model="form.supportsReasoning" />
        </el-form-item>
        <el-form-item v-if="canSetPlatformShared" label="平台只读共享">
          <el-switch v-model="form.platformShared" />
        </el-form-item>
        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
      </el-form>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
