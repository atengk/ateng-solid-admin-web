<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import { getTenantOptions, type TenantOptionVO } from '@/api/system/tenant';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { ElMessage } from 'element-plus';
import {
  getJobDetail,
  triggerJob,
  type JobInfoVO,
  type JobTriggerAcceptedVO,
  type JobTriggerRequest,
} from '../api/jobLocal';
import {
  MAX_PARAMS_LENGTH,
  RESERVED_PARAM_KEYS,
  resolveJobSourceMeta,
  resolveTenantModeLabel,
  validateJsonObjectString,
} from '../jobLocalHelper';

/**
 * 定时任务异步手动触发弹窗（540px）：
 * - 校验合法顶层 JSON 对象，并显式提醒保留键 traceId/userId/tenantId 由服务端强制剥离；
 * - 仅当多租户开启且任务配置为 PARAM 入参模态时展示目标租户下拉选择框。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'JobTriggerDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标任务信息。 */
  job: JobInfoVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'triggered', accepted: JobTriggerAcceptedVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const authStore = useAuthStore();
const formRef = ref<FormInstance>();
const submitError = ref<string>('');
const defaultParamsPreview = ref<string>('');
const tenantOptions = ref<TenantOptionVO[]>([]);
const tenantOptionsLoading = ref<boolean>(false);

const form = reactive<{
  params: string;
  targetTenantId: string;
}>({
  params: '',
  targetTenantId: '',
});

const showTargetTenantSelector = computed<boolean>(
  () => authStore.tenantEnabled && props.job?.tenantMode === 'PARAM',
);

const sourceMeta = computed(() => resolveJobSourceMeta(props.job?.jobSource));

const formRules: FormRules = {
  params: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        const check = validateJsonObjectString(value, MAX_PARAMS_LENGTH);
        if (!check.valid) {
          callback(new Error(check.message ?? '触发参数格式不合法'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  targetTenantId: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (!showTargetTenantSelector.value) {
          callback();
          return;
        }
        if (!value || !value.trim()) {
          callback(new Error('入参指定租户模态必须选择目标执行租户'));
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
  defaultParamsPreview.value = '';
  form.params = '';
  form.targetTenantId = '';
  formRef.value?.clearValidate();
}

async function prepareTriggerContext(): Promise<void> {
  resetState();
  const targetJob = props.job;
  if (!targetJob) {
    return;
  }

  const tasks: Array<Promise<void>> = [];

  if (targetJob.jobSource === 'DYNAMIC') {
    tasks.push(
      getJobDetail(targetJob.id)
        .then(detail => {
          defaultParamsPreview.value = detail.defaultParams?.trim() ?? '';
        })
        .catch(() => {
          defaultParamsPreview.value = '';
        }),
    );
  }

  if (showTargetTenantSelector.value) {
    tenantOptionsLoading.value = true;
    tasks.push(
      getTenantOptions()
        .then(list => {
          tenantOptions.value =
            list.length > 0
              ? list
              : [{ id: '0', tenantCode: '000000', tenantName: '平台默认租户' }];
        })
        .catch(() => {
          tenantOptions.value = [{ id: '0', tenantCode: '000000', tenantName: '平台默认租户' }];
        })
        .finally(() => {
          tenantOptionsLoading.value = false;
        }),
    );
  } else {
    tenantOptions.value = [];
  }

  await Promise.all(tasks);
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!props.job?.id) {
    return false;
  }
  submitError.value = '';
  const payload: JobTriggerRequest = {};
  const trimmedParams = form.params.trim();
  if (trimmedParams) {
    payload.params = trimmedParams;
  }
  if (showTargetTenantSelector.value && form.targetTenantId.trim()) {
    payload.targetTenantId = form.targetTenantId.trim();
  }

  try {
    const accepted = await triggerJob(props.job.id, payload);
    emit('triggered', accepted);
    return true;
  } catch (error) {
    const message = resolveContextualErrorMessage(error, '提交手动触发任务失败，请稍后重试');
    submitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
    }
    return false;
  }
}

watch(
  () => [props.modelValue, props.job?.id] as const,
  ([opened]) => {
    if (opened) {
      void prepareTriggerContext();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="手动异步触发任务"
    width="540px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetState"
  >
    <div data-testid="job-local-trigger-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="job-local-trigger-error" />

      <div
        v-if="job"
        class="flex flex-col gap-1.5 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5 text-[13px]"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="font-medium text-ink">{{ job.jobName }}</span>
            <el-tag size="small" :type="sourceMeta.tagType" :effect="sourceMeta.effect">
              {{ sourceMeta.label }}
            </el-tag>
          </div>
          <span class="text-xs text-ink-secondary">
            {{ resolveTenantModeLabel(job.tenantMode) }}
          </span>
        </div>

        <div
          v-if="job.jobSource === 'DYNAMIC' && defaultParamsPreview"
          class="mt-1 rounded bg-surface px-2 py-1 font-mono text-xs text-ink-secondary"
        >
          持久化默认参数参考：{{ defaultParamsPreview }}
        </div>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="112px"
      >
        <el-form-item
          v-if="showTargetTenantSelector"
          label="目标执行租户"
          prop="targetTenantId"
        >
          <el-select
            v-model="form.targetTenantId"
            data-testid="job-local-trigger-tenant-select"
            :loading="tenantOptionsLoading"
            filterable
            class="w-full"
            placeholder="请选择本次异步执行绑定的可用租户"
          >
            <el-option
              v-for="tenant in tenantOptions"
              :key="tenant.id"
              :label="`${tenant.tenantName} (${tenant.tenantCode})`"
              :value="tenant.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="运行时参数" prop="params">
          <div class="flex w-full flex-col gap-1.5">
            <el-input
              v-model="form.params"
              data-testid="job-local-trigger-params-input"
              type="textarea"
              :rows="4"
              placeholder='可选，输入顶层 JSON 对象以覆盖同键默认参数，例如 {"message":"manual"}'
            />
            <p
              data-testid="job-local-trigger-reserved-hint"
              class="text-xs leading-relaxed text-ink-secondary"
            >
              保留键 {{ RESERVED_PARAM_KEYS.join('、') }} 将由服务端强制剥离。
            </p>
          </div>
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="job-local-trigger-submit"
        type="primary"
        :loading="loading"
        @click="confirm"
      >
        立即异步执行
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
