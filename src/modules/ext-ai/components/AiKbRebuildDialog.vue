<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElForm,
  ElFormItem,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_KB_RETRIEVAL_MODE_OPTIONS,
  AI_KB_SPLITTER_OPTIONS,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  getAiModelOptions,
  rebuildAiKb,
  type AiKbPageItemVO,
  type AiKbRetrievalMode,
  type AiKbSplitterType,
  type AiModelOptionVO,
} from '../api/ai';

/**
 * 知识库异步换模与索引版本原子重建确认弹窗。
 * 提示重建期间旧版本保持在线只读，并发文档上传、删改与切片编辑会被互斥锁定。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiKbRebuildDialog' });

const props = defineProps<{
  /** 弹窗显隐状态。 */
  modelValue: boolean;
  /** 目标知识库行记录。 */
  kb: AiKbPageItemVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'rebuilt'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const embeddingModels = ref<AiModelOptionVO[]>([]);
const submitting = ref<boolean>(false);
const errorMessage = ref<string>('');

const form = reactive<{
  targetRetrievalMode: AiKbRetrievalMode;
  targetEmbeddingModelId: string;
  splitterType: AiKbSplitterType;
  chunkSize: number;
  chunkOverlap: number;
}>({
  targetRetrievalMode: 'HYBRID',
  targetEmbeddingModelId: '',
  splitterType: 'RECURSIVE',
  chunkSize: 500,
  chunkOverlap: 80,
});

async function prepare(): Promise<void> {
  errorMessage.value = '';
  if (props.kb) {
    form.targetRetrievalMode = props.kb.retrievalMode;
    form.targetEmbeddingModelId = props.kb.embeddingModelId ?? '';
    form.splitterType = props.kb.splitterType;
    form.chunkSize = props.kb.chunkSize;
    form.chunkOverlap = props.kb.chunkOverlap;
  }
  try {
    embeddingModels.value = await getAiModelOptions('EMBEDDING');
  } catch {
    embeddingModels.value = [];
  }
}

async function handleConfirm(): Promise<void> {
  if (!props.kb) {
    return;
  }
  if (form.targetRetrievalMode === 'HYBRID' && !form.targetEmbeddingModelId) {
    errorMessage.value = '混合检索模式必须选择目标嵌入模型';
    return;
  }
  submitting.value = true;
  errorMessage.value = '';
  try {
    await rebuildAiKb(props.kb.id, {
      targetRetrievalMode: form.targetRetrievalMode,
      targetEmbeddingModelId:
        form.targetRetrievalMode === 'HYBRID' ? form.targetEmbeddingModelId : null,
      splitterType: form.splitterType,
      chunkSize: form.chunkSize,
      chunkOverlap: form.chunkOverlap,
    });
    ElMessage.success('已发起异步索引重建，完成后将自动原子切换');
    visible.value = false;
    emit('rebuilt');
  } catch (error) {
    const msg = resolveAiErrorMessage(error, '触发知识库索引重建失败');
    errorMessage.value = msg;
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
      void prepare();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="kb ? `更换模型并重建索引 — ${kb.kbName}` : '更换模型并重建索引'"
    width="560px"
    confirm-text="确认发起重建"
    :confirm-loading="submitting"
    @confirm="handleConfirm"
  >
    <div class="flex flex-col gap-3">
      <el-alert
        type="warning"
        show-icon
        :closable="false"
        title="重建期间将写入下一索引版本（v+1），旧版本持续提供只读检索；期间互斥禁止上传、删除或修改文档与切片。"
      />
      <FormErrorBanner :message="errorMessage" />
      <el-form :model="form" label-width="110px">
        <el-form-item label="目标检索模式">
          <el-select v-model="form.targetRetrievalMode" class="w-full">
            <el-option
              v-for="opt in AI_KB_RETRIEVAL_MODE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.targetRetrievalMode === 'HYBRID'" label="目标嵌入模型">
          <el-select
            v-model="form.targetEmbeddingModelId"
            class="w-full"
            placeholder="请选择嵌入模型"
          >
            <el-option
              v-for="m in embeddingModels"
              :key="m.id"
              :label="`${m.modelName}${m.embeddingDimension ? ` (${m.embeddingDimension}维)` : ''}`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="分块策略">
          <el-select v-model="form.splitterType" class="w-full">
            <el-option
              v-for="opt in AI_KB_SPLITTER_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <div class="grid grid-cols-2 gap-3">
          <el-form-item label="分块大小">
            <el-input-number v-model="form.chunkSize" :min="100" :max="4000" :step="50" class="w-full" />
          </el-form-item>
          <el-form-item label="重叠长度">
            <el-input-number v-model="form.chunkOverlap" :min="0" :max="1000" :step="10" class="w-full" />
          </el-form-item>
        </div>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
