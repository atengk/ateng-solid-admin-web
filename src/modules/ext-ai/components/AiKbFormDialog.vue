<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import {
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
import { AtengDialog } from '@atengk/element-plus';
import { getDeptOptions, type DeptTreeVO } from '@/api/system/dept';
import { getRoleOptions, type RoleOptionVO } from '@/api/system/role';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_KB_RETRIEVAL_MODE_OPTIONS,
  AI_KB_SPLITTER_OPTIONS,
  AI_VISIBILITY_SCOPE_OPTIONS,
  resolveAiErrorMessage,
} from '../aiHelper';
import {
  createAiKb,
  getAiKbDetail,
  getAiModelOptions,
  updateAiKb,
  type AiKbRetrievalMode,
  type AiKbSplitterType,
  type AiModelOptionVO,
  type AiVisibilityScope,
} from '../api/ai';

/**
 * 知识库新建与编辑弹窗：
 * 新建锁定检索模式与嵌入模型（维度快照），编辑态禁直改检索模式与模型并引导走异步换模重建。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiKbFormDialog' });

const props = defineProps<{
  /** 弹窗显隐状态。 */
  modelValue: boolean;
  /** 操作模式。 */
  mode: 'create' | 'edit';
  /** 编辑目标知识库主键。 */
  kbId?: string;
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
const embeddingModels = ref<AiModelOptionVO[]>([]);
const deptOptions = ref<Array<{ id: string; label: string }>>([]);
const roleOptions = ref<RoleOptionVO[]>([]);

const form = reactive<{
  kbCode: string;
  kbName: string;
  description: string;
  retrievalMode: AiKbRetrievalMode;
  embeddingModelId: string;
  splitterType: AiKbSplitterType;
  chunkSize: number;
  chunkOverlap: number;
  visibilityScope: AiVisibilityScope;
  visibilityDeptIds: string[];
  visibilityRoleIds: string[];
  enabled: boolean;
}>({
  kbCode: '',
  kbName: '',
  description: '',
  retrievalMode: 'HYBRID',
  embeddingModelId: '',
  splitterType: 'RECURSIVE',
  chunkSize: 500,
  chunkOverlap: 80,
  visibilityScope: 'ALL_TENANT',
  visibilityDeptIds: [],
  visibilityRoleIds: [],
  enabled: true,
});

const rules = computed<FormRules>(() => ({
  kbCode:
    props.mode === 'create'
      ? [{ required: true, message: '请输入知识库编码', trigger: 'blur' }]
      : [],
  kbName: [{ required: true, message: '请输入知识库名称', trigger: 'blur' }],
  embeddingModelId:
    props.mode === 'create' && form.retrievalMode === 'HYBRID'
      ? [{ required: true, message: '混合检索模式必须绑定嵌入模型', trigger: 'change' }]
      : [],
}));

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
  form.kbCode = '';
  form.kbName = '';
  form.description = '';
  form.retrievalMode = 'HYBRID';
  form.embeddingModelId = '';
  form.splitterType = 'RECURSIVE';
  form.chunkSize = 500;
  form.chunkOverlap = 80;
  form.visibilityScope = 'ALL_TENANT';
  form.visibilityDeptIds = [];
  form.visibilityRoleIds = [];
  form.enabled = true;
}

async function loadOptionsAndDetail(): Promise<void> {
  loading.value = true;
  submitError.value = '';
  try {
    const [modelsRes, deptsRes, rolesRes] = await Promise.allSettled([
      getAiModelOptions('EMBEDDING'),
      getDeptOptions(),
      getRoleOptions(),
    ]);
    embeddingModels.value = modelsRes.status === 'fulfilled' ? modelsRes.value : [];
    deptOptions.value =
      deptsRes.status === 'fulfilled' ? flattenDeptTree(deptsRes.value) : [];
    roleOptions.value = rolesRes.status === 'fulfilled' ? rolesRes.value : [];

    if (props.mode === 'edit' && props.kbId) {
      const detail = await getAiKbDetail(props.kbId);
      form.kbCode = detail.kbCode;
      form.kbName = detail.kbName;
      form.description = detail.description ?? '';
      form.retrievalMode = detail.retrievalMode;
      form.embeddingModelId = detail.embeddingModelId ?? '';
      form.splitterType = detail.splitterType;
      form.chunkSize = detail.chunkSize;
      form.chunkOverlap = detail.chunkOverlap;
      form.visibilityScope = detail.visibilityScope;
      form.visibilityDeptIds = [...(detail.visibilityDeptIds ?? [])];
      form.visibilityRoleIds = [...(detail.visibilityRoleIds ?? [])];
      form.enabled = detail.enabled;
    }
  } catch (error) {
    submitError.value = resolveAiErrorMessage(error, '加载知识库详情失败');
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

  submitting.value = true;
  submitError.value = '';
  try {
    if (props.mode === 'create') {
      await createAiKb({
        kbCode: form.kbCode.trim(),
        kbName: form.kbName.trim(),
        description: form.description.trim() || undefined,
        retrievalMode: form.retrievalMode,
        embeddingModelId: form.retrievalMode === 'HYBRID' ? form.embeddingModelId || null : null,
        splitterType: form.splitterType,
        chunkSize: form.chunkSize,
        chunkOverlap: form.chunkOverlap,
        visibilityScope: form.visibilityScope,
        visibilityDeptIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityDeptIds : [],
        visibilityRoleIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityRoleIds : [],
        enabled: form.enabled,
      });
      ElMessage.success('已创建知识库');
    } else if (props.kbId) {
      await updateAiKb(props.kbId, {
        kbName: form.kbName.trim(),
        description: form.description.trim() || undefined,
        splitterType: form.splitterType,
        chunkSize: form.chunkSize,
        chunkOverlap: form.chunkOverlap,
        visibilityScope: form.visibilityScope,
        visibilityDeptIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityDeptIds : [],
        visibilityRoleIds:
          form.visibilityScope === 'SPECIFIED_DEPT_ROLE' ? form.visibilityRoleIds : [],
        enabled: form.enabled,
      });
      ElMessage.success('已更新知识库配置');
    }
    visible.value = false;
    emit('saved');
  } catch (error) {
    const message = resolveAiErrorMessage(error, '保存知识库失败');
    submitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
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
      void loadOptionsAndDetail();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="mode === 'create' ? '新建知识库' : '编辑知识库'"
    width="620px"
    :confirm-loading="submitting"
    @confirm="handleSubmit"
  >
    <div v-loading="loading" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" />
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-width="110px"
      >
        <el-form-item label="知识库编码" prop="kbCode">
          <el-input
            v-model="form.kbCode"
            maxlength="64"
            placeholder="例如：hr_policy"
            :disabled="mode === 'edit'"
          />
        </el-form-item>
        <el-form-item label="知识库名称" prop="kbName">
          <el-input v-model="form.kbName" maxlength="120" placeholder="请输入知识库名称" />
        </el-form-item>
        <el-form-item label="检索模式" prop="retrievalMode">
          <el-select
            v-model="form.retrievalMode"
            class="w-full"
            :disabled="mode === 'edit'"
          >
            <el-option
              v-for="opt in AI_KB_RETRIEVAL_MODE_OPTIONS"
              :key="opt.value"
              :label="opt.label"
              :value="opt.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item
          v-if="form.retrievalMode === 'HYBRID'"
          label="嵌入模型"
          prop="embeddingModelId"
        >
          <el-select
            v-model="form.embeddingModelId"
            class="w-full"
            placeholder="选择嵌入模型（建库后不可直改）"
            :disabled="mode === 'edit'"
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
        <el-form-item label="可见范围">
          <el-select v-model="form.visibilityScope" class="w-full">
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
            <el-select
              v-model="form.visibilityDeptIds"
              multiple
              filterable
              class="w-full"
              placeholder="选择可见部门"
            >
              <el-option
                v-for="d in deptOptions"
                :key="d.id"
                :label="d.label"
                :value="d.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="授权角色">
            <el-select
              v-model="form.visibilityRoleIds"
              multiple
              filterable
              class="w-full"
              placeholder="选择可见角色"
            >
              <el-option
                v-for="r in roleOptions"
                :key="r.id"
                :label="r.roleName"
                :value="r.id"
              />
            </el-select>
          </el-form-item>
        </template>
        <el-form-item label="说明描述">
          <el-input v-model="form.description" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
        <el-form-item label="启用状态">
          <el-switch v-model="form.enabled" />
        </el-form-item>
      </el-form>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
