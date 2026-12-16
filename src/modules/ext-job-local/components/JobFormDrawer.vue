<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElForm,
  ElFormItem,
  ElIcon,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElSkeleton,
  ElSwitch,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { ArrowDown, ArrowUp } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  createJob,
  getJobDetail,
  getJobHandlers,
  previewJobCron,
  updateJob,
  type EditableJobTriggerType,
  type JobCreateRequest,
  type JobHandlerOptionVO,
  type JobSource,
  type JobUpdateRequest,
  type LocalJobStatus,
  type LocalJobStrategy,
  type LocalJobTenantMode,
} from '../api/jobLocal';
import {
  CLUSTER_LOCK_AUTO_RENEW_OPTIONS,
  COMMON_TIME_ZONE_OPTIONS,
  CRON_PRESETS,
  CRON_PREVIEW_DEBOUNCE_MS,
  DURATION_UNIT_OPTIONS,
  DYNAMIC_JOB_NAME_PATTERN,
  EDITABLE_TRIGGER_TYPE_OPTIONS,
  MAX_PARAMS_LENGTH,
  MIN_PERIOD_INTERVAL_MS,
  RESERVED_PARAM_KEYS,
  STRATEGY_OPTIONS,
  TENANT_MODE_OPTIONS,
  combineDurationFromUnit,
  splitDurationToUnit,
  validateJsonObjectString,
  type ClusterLockAutoRenewChoice,
  type DurationUnit,
} from '../jobLocalHelper';

/**
 * 定时任务新增 / 编辑抽屉（680px）：
 * - 新建限定 DYNAMIC 并支持选定白名单处理器后带出说明与参数示例；
 * - 编辑 STATIC 任务锁定处理器、默认参数与高级策略区，仅提交触发规则、启停与描述备注；
 * - 支持 Cron 快捷预设、300ms 防抖后端预演未来 5 次触发时间及固定频率/延迟友好单位转换。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'JobFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create=新增动态任务，edit=编辑静态或动态任务）。 */
  mode: 'create' | 'edit';
  /** 编辑模式下的目标任务主键。 */
  jobId?: string;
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
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

const handlers = ref<JobHandlerOptionVO[]>([]);
const handlersLoading = ref<boolean>(false);
const loadedJobSource = ref<JobSource>('DYNAMIC');
const initialTriggerType = ref<EditableJobTriggerType>('CRON');
const initialZone = ref<string>('');
const initialAutoRenewChoice = ref<ClusterLockAutoRenewChoice>('INHERIT');
const lastAppliedExample = ref<string>('');
const advancedExpanded = ref<boolean>(false);

const cronPreviewTimes = ref<string[]>([]);
const cronPreviewZone = ref<string>('');
const cronPreviewError = ref<string>('');
const cronPreviewLoading = ref<boolean>(false);

let cronDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let cronPreviewAbort: AbortController | null = null;
let cronPreviewSeq = 0;

interface JobDrawerFormState {
  id?: string;
  jobName: string;
  handlerCode: string;
  triggerType: EditableJobTriggerType;
  cronExpression: string;
  periodValue: number;
  periodUnit: DurationUnit;
  zone: string;
  status: LocalJobStatus;
  description: string;
  defaultParams: string;
  strategy: LocalJobStrategy;
  initialDelayMs: number | undefined;
  timeoutMs: number | undefined;
  maxRetries: number;
  retryIntervalMs: number;
  clusterLock: boolean;
  clusterLockAutoRenewChoice: ClusterLockAutoRenewChoice;
  clusterLockLeaseMs: number;
  clusterLockMinHoldMs: number | undefined;
  tenantMode: LocalJobTenantMode;
  tenantConcurrency: number;
  remark: string;
}

const form = reactive<JobDrawerFormState>({
  id: undefined,
  jobName: '',
  handlerCode: '',
  triggerType: 'CRON',
  cronExpression: '0 0/5 * * * ?',
  periodValue: 60,
  periodUnit: 's',
  zone: '',
  status: 'RUNNING',
  description: '',
  defaultParams: '',
  strategy: 'DISCARD',
  initialDelayMs: 0,
  timeoutMs: undefined,
  maxRetries: 0,
  retryIntervalMs: 1000,
  clusterLock: false,
  clusterLockAutoRenewChoice: 'INHERIT',
  clusterLockLeaseMs: 300000,
  clusterLockMinHoldMs: undefined,
  tenantMode: 'IGNORE',
  tenantConcurrency: 1,
  remark: '',
});

const isEditMode = computed<boolean>(() => props.mode === 'edit');
const isStaticEdit = computed<boolean>(
  () => isEditMode.value && loadedJobSource.value === 'STATIC',
);
const drawerTitle = computed<string>(() => {
  if (!isEditMode.value) {
    return '新增动态定时任务';
  }
  return isStaticEdit.value ? '编辑静态注解任务' : '编辑动态定时任务';
});

const selectedHandlerOption = computed<JobHandlerOptionVO | undefined>(() =>
  handlers.value.find(item => item.handlerCode === form.handlerCode),
);

const formRules: FormRules = {
  jobName: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (isEditMode.value) {
          callback();
          return;
        }
        const trimmed = typeof value === 'string' ? value.trim() : '';
        if (!trimmed) {
          callback(new Error('请输入任务唯一名称'));
          return;
        }
        if (!DYNAMIC_JOB_NAME_PATTERN.test(trimmed)) {
          callback(new Error('仅支持字母、数字、点、下划线与连字符，长度 2~100 位'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  handlerCode: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (isStaticEdit.value) {
          callback();
          return;
        }
        if (!value || !value.trim()) {
          callback(new Error('请选择受管白名单处理器'));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  triggerType: [{ required: true, message: '请选择触发类型', trigger: 'change' }],
  cronExpression: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (form.triggerType !== 'CRON') {
          callback();
          return;
        }
        if (!value || !value.trim()) {
          callback(new Error('请输入 6 位 Spring Cron 表达式'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  periodValue: [
    {
      validator: (_rule, value: number | undefined, callback) => {
        if (form.triggerType === 'CRON' || form.triggerType === 'MANUAL') {
          callback();
          return;
        }
        if (value === undefined || value === null || !Number.isFinite(value) || value <= 0) {
          callback(new Error('请输入大于 0 的调起间隔'));
          return;
        }
        const totalMs = combineDurationFromUnit(value, form.periodUnit);
        if (totalMs < MIN_PERIOD_INTERVAL_MS) {
          callback(new Error(`调度间隔换算后不能低于 ${MIN_PERIOD_INTERVAL_MS} 毫秒`));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  defaultParams: [
    {
      validator: (_rule, value: string | undefined, callback) => {
        if (isStaticEdit.value) {
          callback();
          return;
        }
        const check = validateJsonObjectString(value, MAX_PARAMS_LENGTH);
        if (!check.valid) {
          callback(new Error(check.message ?? '默认参数格式非法'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
};

function clearCronPreviewTasks(): void {
  if (cronDebounceTimer !== undefined) {
    clearTimeout(cronDebounceTimer);
    cronDebounceTimer = undefined;
  }
  if (cronPreviewAbort) {
    cronPreviewAbort.abort();
    cronPreviewAbort = null;
  }
  cronPreviewLoading.value = false;
}

function resetCronPreviewState(): void {
  clearCronPreviewTasks();
  cronPreviewSeq += 1;
  cronPreviewTimes.value = [];
  cronPreviewZone.value = '';
  cronPreviewError.value = '';
}

function scheduleCronPreview(rawCron: string): void {
  clearCronPreviewTasks();
  const trimmed = rawCron.trim();
  if (!trimmed) {
    cronPreviewTimes.value = [];
    cronPreviewZone.value = '';
    cronPreviewError.value = '';
    return;
  }

  const currentSeq = ++cronPreviewSeq;
  cronDebounceTimer = setTimeout(() => {
    void executeCronPreview(trimmed, currentSeq);
  }, CRON_PREVIEW_DEBOUNCE_MS);
}

async function executeCronPreview(cron: string, seq: number): Promise<void> {
  cronPreviewAbort = new AbortController();
  cronPreviewLoading.value = true;
  cronPreviewError.value = '';
  try {
    const zoneArg = form.zone.trim() || undefined;
    const preview = await previewJobCron(cron, 5, cronPreviewAbort.signal, zoneArg);
    if (seq !== cronPreviewSeq) {
      return;
    }
    if (preview.valid) {
      cronPreviewTimes.value = preview.nextExecutionTimes;
      cronPreviewZone.value = preview.zone ?? zoneArg ?? '';
      cronPreviewError.value = '';
    } else {
      cronPreviewTimes.value = [];
      cronPreviewZone.value = '';
      cronPreviewError.value = 'Cron 表达式不合法';
    }
  } catch (error) {
    if (seq !== cronPreviewSeq) {
      return;
    }
    cronPreviewTimes.value = [];
    cronPreviewZone.value = '';
    cronPreviewError.value = resolveContextualErrorMessage(error, 'Cron 表达式校验失败');
  } finally {
    if (seq === cronPreviewSeq) {
      cronPreviewLoading.value = false;
      cronPreviewAbort = null;
    }
  }
}

function applyCronPreset(cron: string): void {
  form.cronExpression = cron;
  void formRef.value?.clearValidate(['cronExpression']);
  scheduleCronPreview(cron);
}

function resetFormFields(): void {
  loadedJobSource.value = 'DYNAMIC';
  initialTriggerType.value = 'CRON';
  initialZone.value = '';
  initialAutoRenewChoice.value = 'INHERIT';
  lastAppliedExample.value = '';
  advancedExpanded.value = false;
  form.id = undefined;
  form.jobName = '';
  form.handlerCode = '';
  form.triggerType = 'CRON';
  form.cronExpression = '0 0/5 * * * ?';
  form.periodValue = 60;
  form.periodUnit = 's';
  form.zone = '';
  form.status = 'RUNNING';
  form.description = '';
  form.defaultParams = '';
  form.strategy = 'DISCARD';
  form.initialDelayMs = 0;
  form.timeoutMs = undefined;
  form.maxRetries = 0;
  form.retryIntervalMs = 1000;
  form.clusterLock = false;
  form.clusterLockAutoRenewChoice = 'INHERIT';
  form.clusterLockLeaseMs = 300000;
  form.clusterLockMinHoldMs = undefined;
  form.tenantMode = 'IGNORE';
  form.tenantConcurrency = 1;
  form.remark = '';
  resetCronPreviewState();
  resetDialogState();
  formRef.value?.clearValidate();
}

function applyDetailToForm(detail: Awaited<ReturnType<typeof getJobDetail>>): void {
  loadedJobSource.value = detail.jobSource;
  initialTriggerType.value = detail.triggerType;
  form.id = detail.id;
  form.jobName = detail.jobName;
  form.handlerCode = detail.handlerCode ?? '';
  form.triggerType = detail.triggerType;
  form.cronExpression = detail.cronExpression ?? '0 0/5 * * * ?';

  const ms =
    detail.triggerType === 'FIXED_RATE'
      ? detail.fixedRateMs
      : detail.triggerType === 'FIXED_DELAY'
        ? detail.fixedDelayMs
        : null;
  const split = splitDurationToUnit(ms);
  form.periodValue = split.value;
  form.periodUnit = split.unit;

  form.zone = detail.zone ?? '';
  initialZone.value = form.zone;
  form.status = detail.triggerType === 'MANUAL' ? 'RUNNING' : detail.status;
  form.description = detail.description ?? '';
  form.defaultParams = detail.defaultParams ?? '';
  lastAppliedExample.value = form.defaultParams;
  form.strategy = detail.strategy ?? 'DISCARD';
  form.initialDelayMs = detail.initialDelayMs ?? undefined;
  form.timeoutMs = detail.timeoutMs ?? undefined;
  form.maxRetries = detail.maxRetries ?? 0;
  form.retryIntervalMs = detail.retryIntervalMs ?? 1000;
  form.clusterLock = Boolean(detail.clusterLock);
  const autoRenewChoice: ClusterLockAutoRenewChoice =
    detail.clusterLockAutoRenew === true
      ? 'ENABLE'
      : detail.clusterLockAutoRenew === false
        ? 'DISABLE'
        : 'INHERIT';
  form.clusterLockAutoRenewChoice = autoRenewChoice;
  initialAutoRenewChoice.value = autoRenewChoice;
  form.clusterLockLeaseMs = detail.clusterLockLeaseMs ?? 300000;
  form.clusterLockMinHoldMs = detail.clusterLockMinHoldMs ?? undefined;
  form.tenantMode = detail.tenantMode ?? 'IGNORE';
  form.tenantConcurrency = detail.tenantConcurrency ?? 1;
  form.remark = detail.remark ?? '';
}

function handleHandlerChange(handlerCode: string): void {
  const option = handlers.value.find(item => item.handlerCode === handlerCode);
  if (!option) {
    return;
  }
  const example = option.defaultParamsExample?.trim() ?? '';
  const current = form.defaultParams.trim();
  if (!current || current === lastAppliedExample.value.trim()) {
    form.defaultParams = example;
    lastAppliedExample.value = example;
  }
}

async function loadHandlersList(): Promise<void> {
  handlersLoading.value = true;
  try {
    handlers.value = await getJobHandlers();
  } catch {
    handlers.value = [];
  } finally {
    handlersLoading.value = false;
  }
}

async function loadDrawerData(): Promise<void> {
  resetFormFields();
  void loadHandlersList();

  if (!isEditMode.value) {
    if (form.triggerType === 'CRON' && form.cronExpression.trim()) {
      scheduleCronPreview(form.cronExpression);
    }
    return;
  }

  if (!props.jobId) {
    return;
  }

  await runDetailLoad({
    loader: () => getJobDetail(props.jobId as string),
    onLoaded: detail => {
      applyDetailToForm(detail);
      if (detail.triggerType === 'CRON' && form.cronExpression.trim()) {
        scheduleCronPreview(form.cronExpression);
      }
    },
    errorFallback: '加载定时任务详情失败，请稍后重试',
  });
}

function buildTriggerPayload(): Pick<
  JobUpdateRequest,
  'triggerType' | 'cronExpression' | 'fixedRateMs' | 'fixedDelayMs'
> {
  if (form.triggerType === 'MANUAL') {
    return {
      triggerType: 'MANUAL',
    };
  }
  if (form.triggerType === 'CRON') {
    return {
      triggerType: 'CRON',
      cronExpression: form.cronExpression.trim(),
    };
  }
  const ms = combineDurationFromUnit(form.periodValue, form.periodUnit);
  if (form.triggerType === 'FIXED_RATE') {
    return {
      triggerType: 'FIXED_RATE',
      fixedRateMs: ms,
    };
  }
  return {
    triggerType: 'FIXED_DELAY',
    fixedDelayMs: ms,
  };
}

function buildCreatePayload(): JobCreateRequest {
  const triggerPayload = buildTriggerPayload();
  const trimmedParams = form.defaultParams.trim();
  const trimmedZone = form.zone.trim();
  return {
    jobName: form.jobName.trim(),
    handlerCode: form.handlerCode.trim(),
    triggerType: triggerPayload.triggerType ?? form.triggerType,
    cronExpression: triggerPayload.cronExpression,
    fixedRateMs: triggerPayload.fixedRateMs,
    fixedDelayMs: triggerPayload.fixedDelayMs,
    initialDelayMs: form.initialDelayMs,
    strategy: form.strategy,
    timeoutMs: form.timeoutMs,
    maxRetries: form.maxRetries,
    retryIntervalMs: form.retryIntervalMs,
    clusterLock: form.clusterLock,
    ...(form.clusterLockAutoRenewChoice !== 'INHERIT'
      ? { clusterLockAutoRenew: form.clusterLockAutoRenewChoice === 'ENABLE' }
      : {}),
    clusterLockLeaseMs: form.clusterLockLeaseMs,
    clusterLockMinHoldMs: form.clusterLockMinHoldMs,
    ...(trimmedZone ? { zone: trimmedZone } : {}),
    tenantMode: form.tenantMode,
    tenantConcurrency: form.tenantConcurrency,
    status: form.triggerType === 'MANUAL' ? 'RUNNING' : form.status,
    description: form.description.trim() || undefined,
    defaultParams: trimmedParams || undefined,
    remark: form.remark.trim() || undefined,
  };
}

function buildUpdatePayload(): JobUpdateRequest {
  const triggerPayload = buildTriggerPayload();
  if (isStaticEdit.value) {
    return {
      ...triggerPayload,
      status: form.triggerType === 'MANUAL' ? 'RUNNING' : form.status,
      description: form.description.trim(),
      remark: form.remark.trim(),
    };
  }
  const trimmedZone = form.zone.trim();
  const zoneUpdate: Pick<JobUpdateRequest, 'zone'> = trimmedZone
    ? { zone: trimmedZone }
    : initialZone.value
      ? { zone: '' }
      : {};
  const autoRenewUpdate: Pick<
    JobUpdateRequest,
    'clusterLockAutoRenew' | 'clearClusterLockAutoRenew'
  > =
    form.clusterLockAutoRenewChoice === 'INHERIT'
      ? initialAutoRenewChoice.value !== 'INHERIT'
        ? { clearClusterLockAutoRenew: true }
        : {}
      : { clusterLockAutoRenew: form.clusterLockAutoRenewChoice === 'ENABLE' };
  return {
    handlerCode: form.handlerCode.trim(),
    ...triggerPayload,
    initialDelayMs: form.initialDelayMs,
    strategy: form.strategy,
    timeoutMs: form.timeoutMs,
    maxRetries: form.maxRetries,
    retryIntervalMs: form.retryIntervalMs,
    clusterLock: form.clusterLock,
    clusterLockLeaseMs: form.clusterLockLeaseMs,
    clusterLockMinHoldMs: form.clusterLockMinHoldMs,
    ...zoneUpdate,
    ...autoRenewUpdate,
    tenantMode: form.tenantMode,
    tenantConcurrency: form.tenantConcurrency,
    status: form.triggerType === 'MANUAL' ? 'RUNNING' : form.status,
    description: form.description.trim(),
    defaultParams: form.defaultParams.trim(),
    remark: form.remark.trim(),
  };
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (detailLoadFailed.value || !detailReady.value) {
    return false;
  }
  submitError.value = '';
  try {
    if (!isEditMode.value) {
      const payload = buildCreatePayload();
      await createJob(payload);
      ElMessage.success(`已新增动态定时任务【${payload.jobName}】`);
    } else if (form.id) {
      const payload = buildUpdatePayload();
      await updateJob(form.id, payload);
      ElMessage.success(`已保存定时任务【${form.jobName}】配置`);
    }
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(error, '保存定时任务配置失败，请核对后重试');
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.jobId] as const,
  ([opened]) => {
    if (opened) {
      void loadDrawerData();
    } else {
      clearCronPreviewTasks();
    }
  },
);

watch(
  () => [form.triggerType, form.cronExpression, form.zone] as const,
  ([triggerType, cron]) => {
    if (!props.modelValue || !detailReady.value) {
      return;
    }
    if (triggerType !== 'CRON') {
      resetCronPreviewState();
      return;
    }
    scheduleCronPreview(cron);
  },
);

onBeforeUnmount(() => {
  clearCronPreviewTasks();
});
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="680px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetFormFields"
  >
    <div data-testid="job-local-form-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="job-local-form-error" />

      <el-alert
        v-if="isStaticEdit"
        data-testid="job-local-static-readonly-banner"
        type="info"
        show-icon
        :closable="false"
        title="静态注解任务仅允许调整触发规则、启停状态与描述备注；处理器、默认参数及高级策略由代码注解锁定。"
      />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="8" animated />

      <el-form
        v-else
        ref="formRef"
        v-loading="detailLoading"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="112px"
      >
        <el-form-item label="任务名称" prop="jobName">
          <el-input
            v-model="form.jobName"
            data-testid="job-local-name-input"
            :disabled="isEditMode"
            maxlength="100"
            placeholder="仅限字母/数字/点/下划线/连字符，创建后不可修改"
          />
        </el-form-item>

        <el-form-item v-if="!isStaticEdit" label="白名单处理器" prop="handlerCode">
          <el-select
            v-model="form.handlerCode"
            data-testid="job-local-handler-select"
            :loading="handlersLoading"
            filterable
            class="w-full"
            placeholder="请选择服务端已注册的受管处理器"
            @change="value => handleHandlerChange(String(value ?? ''))"
          >
            <el-option
              v-for="item in handlers"
              :key="item.handlerCode"
              :label="`${item.displayName} (${item.handlerCode})`"
              :value="item.handlerCode"
            />
          </el-select>
          <p
            v-if="selectedHandlerOption?.description"
            class="mt-1 text-xs leading-relaxed text-ink-secondary"
          >
            {{ selectedHandlerOption.description }}
          </p>
        </el-form-item>

        <el-form-item label="触发类型" prop="triggerType">
          <el-radio-group v-model="form.triggerType" data-testid="job-local-trigger-type">
            <el-radio-button
              v-for="opt in EDITABLE_TRIGGER_TYPE_OPTIONS"
              :key="opt.value"
              :value="opt.value"
              :disabled="
                isStaticEdit &&
                (initialTriggerType === 'MANUAL' ? opt.value !== 'MANUAL' : opt.value === 'MANUAL')
              "
            >
              {{ opt.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="form.triggerType === 'CRON'" label="Cron 表达式" prop="cronExpression">
          <div class="flex w-full flex-col gap-2">
            <el-input
              v-model="form.cronExpression"
              data-testid="job-local-cron-input"
              maxlength="100"
              placeholder="标准 Spring 6 位 Cron，如 0 0/5 * * * ?"
            />
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs text-ink-secondary">常用预设：</span>
              <el-button
                v-for="preset in CRON_PRESETS"
                :key="preset.cron"
                :data-testid="`job-local-cron-preset-${preset.label}`"
                size="small"
                plain
                @click="applyCronPreset(preset.cron)"
              >
                {{ preset.label }}
              </el-button>
            </div>
            <div
              data-testid="job-local-cron-preview-list"
              class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs"
            >
              <div class="mb-1 flex items-center justify-between text-ink-secondary">
                <span>
                  未来 5 次执行时刻预演
                  <template v-if="cronPreviewZone">({{ cronPreviewZone }})</template>
                </span>
                <span v-if="cronPreviewLoading">校验计算中...</span>
              </div>
              <p v-if="cronPreviewError" class="text-[var(--solid-danger)]">
                {{ cronPreviewError }}
              </p>
              <ul v-else-if="cronPreviewTimes.length > 0" class="flex flex-col gap-0.5 tabular-nums text-ink">
                <li v-for="(timeItem, idx) in cronPreviewTimes" :key="`${timeItem}-${idx}`">
                  {{ idx + 1 }}. {{ timeItem }}
                </li>
              </ul>
              <span v-else class="text-ink-secondary">输入有效 Cron 表达式后自动预演</span>
            </div>
          </div>
        </el-form-item>

        <el-form-item v-else-if="form.triggerType === 'MANUAL'" label="调度说明">
          <el-alert
            type="info"
            :closable="false"
            show-icon
            title="纯手动触发任务不参与定时轮询，状态固定为运行中，仅通过手工触发接口或管理台触发执行。"
          />
        </el-form-item>

        <el-form-item
          v-else
          :label="form.triggerType === 'FIXED_RATE' ? '固定频率' : '固定延迟'"
          prop="periodValue"
        >
          <div class="flex w-full items-center gap-2">
            <el-input-number
              v-model="form.periodValue"
              data-testid="job-local-period-input"
              :min="1"
              :precision="0"
              controls-position="right"
              class="flex-1"
            />
            <el-select
              v-model="form.periodUnit"
              data-testid="job-local-period-unit"
              class="w-28"
              @change="() => formRef?.validateField('periodValue')"
            >
              <el-option
                v-for="unit in DURATION_UNIT_OPTIONS"
                :key="unit.value"
                :label="unit.label"
                :value="unit.value"
              />
            </el-select>
          </div>
        </el-form-item>

        <el-form-item label="调度时区" prop="zone">
          <el-select
            v-model="form.zone"
            data-testid="job-local-zone-select"
            :disabled="isStaticEdit"
            filterable
            allow-create
            default-first-option
            clearable
            class="w-full"
            placeholder="留空沿用引擎全局默认时区，支持输入如 Asia/Shanghai"
          >
            <el-option
              v-for="tz in COMMON_TIME_ZONE_OPTIONS"
              :key="tz.value"
              :label="tz.label"
              :value="tz.value"
            />
          </el-select>
        </el-form-item>

        <el-form-item v-if="form.triggerType !== 'MANUAL'" label="运行状态" prop="status">
          <el-radio-group v-model="form.status" data-testid="job-local-status-radio">
            <el-radio-button value="RUNNING">运行中</el-radio-button>
            <el-radio-button value="PAUSED">暂停</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item v-if="!isStaticEdit" label="默认 JSON 参数" prop="defaultParams">
          <div class="flex w-full flex-col gap-1">
            <el-input
              v-model="form.defaultParams"
              data-testid="job-local-default-params-input"
              type="textarea"
              :rows="3"
              placeholder='可选，必须为顶层 JSON 对象，例如 {"message":"ok"}'
            />
            <span class="text-xs text-ink-secondary">
              保留键 {{ RESERVED_PARAM_KEYS.join('、') }} 将由服务端强制剥离防上下文伪造。
            </span>
          </div>
        </el-form-item>

        <el-form-item label="任务描述" prop="description">
          <el-input
            v-model="form.description"
            data-testid="job-local-description-input"
            maxlength="500"
            placeholder="简述定时任务业务职责"
          />
        </el-form-item>

        <div class="mb-2 border-t border-border pt-2">
          <el-button
            data-testid="job-local-advanced-toggle"
            link
            type="primary"
            @click="advancedExpanded = !advancedExpanded"
          >
            <span>{{ advancedExpanded ? '收起高级调度与容错策略' : '展开高级调度与容错策略' }}</span>
            <el-icon class="ml-1">
              <ArrowUp v-if="advancedExpanded" />
              <ArrowDown v-else />
            </el-icon>
          </el-button>
        </div>

        <div
          v-show="advancedExpanded"
          data-testid="job-local-advanced-panel"
          class="flex flex-col gap-1 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
        >
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-medium text-ink-secondary">调度并发与集群容错策略</span>
            <el-tag v-if="isStaticEdit" size="small" type="info" effect="plain">静态只读</el-tag>
          </div>

          <el-form-item label="并发策略">
            <el-select v-model="form.strategy" :disabled="isStaticEdit" class="w-full">
              <el-option
                v-for="item in STRATEGY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="首次延迟(ms)">
              <el-input-number
                v-model="form.initialDelayMs"
                :disabled="isStaticEdit"
                :min="0"
                :precision="0"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>

            <el-form-item label="超时阈值(ms)">
              <el-input-number
                v-model="form.timeoutMs"
                :disabled="isStaticEdit"
                :min="100"
                :precision="0"
                controls-position="right"
                placeholder="不限"
                class="w-full"
              />
            </el-form-item>

            <el-form-item label="最大重试次数">
              <el-input-number
                v-model="form.maxRetries"
                :disabled="isStaticEdit"
                :min="0"
                :max="20"
                :precision="0"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>

            <el-form-item label="重试退避(ms)">
              <el-input-number
                v-model="form.retryIntervalMs"
                :disabled="isStaticEdit"
                :min="100"
                :precision="0"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>
          </div>

          <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="多租户模态">
              <el-select v-model="form.tenantMode" :disabled="isStaticEdit" class="w-full">
                <el-option
                  v-for="item in TENANT_MODE_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <el-form-item v-if="form.tenantMode === 'ITERATE'" label="租户并发度">
              <el-input-number
                v-model="form.tenantConcurrency"
                :disabled="isStaticEdit"
                :min="1"
                :max="64"
                :precision="0"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>
          </div>

          <el-form-item label="集群互斥锁">
            <el-switch v-model="form.clusterLock" :disabled="isStaticEdit" />
          </el-form-item>

          <el-form-item label="自动续期策略">
            <el-select
              v-model="form.clusterLockAutoRenewChoice"
              data-testid="job-local-auto-renew-select"
              :disabled="isStaticEdit"
              class="w-full"
            >
              <el-option
                v-for="item in CLUSTER_LOCK_AUTO_RENEW_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <div v-if="form.clusterLock" class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <el-form-item label="锁租约(ms)">
              <el-input-number
                v-model="form.clusterLockLeaseMs"
                :disabled="isStaticEdit"
                :min="1000"
                :precision="0"
                controls-position="right"
                class="w-full"
              />
            </el-form-item>

            <el-form-item label="最小持有(ms)">
              <el-input-number
                v-model="form.clusterLockMinHoldMs"
                :disabled="isStaticEdit"
                :min="0"
                :precision="0"
                controls-position="right"
                placeholder="默认不限"
                class="w-full"
              />
            </el-form-item>
          </div>

          <el-form-item label="运维备注" prop="remark">
            <el-input
              v-model="form.remark"
              maxlength="500"
              placeholder="可选记录调度变更原因或负责团队"
            />
          </el-form-item>
        </div>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        v-if="!detailLoadFailed && detailReady"
        data-testid="job-local-form-submit"
        type="primary"
        :loading="loading || detailLoading"
        @click="confirm"
      >
        {{ isEditMode ? '保存配置' : '创建并装载' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
