<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElCol,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElRow,
  ElSelect,
  ElSkeleton,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { Delete, Plus } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  createOpenWebhook,
  getOpenWebhookDetail,
  updateOpenWebhook,
  type OpenAppVO,
  type OpenWebhookCreateRequest,
  type OpenWebhookEventDefinition,
  type OpenWebhookSecretCreatedVO,
  type OpenWebhookUpdateRequest,
  type OpenWebhookVO,
} from '../api/openPlatform';
import {
  DEFAULT_WEBHOOK_MAX_RETRIES,
  DEFAULT_WEBHOOK_TIMEOUT_MS,
  MAX_CUSTOM_HEADER_COUNT,
  MAX_WEBHOOK_TIMEOUT_MS,
  MIN_WEBHOOK_TIMEOUT_MS,
  formatJsonPretty,
  groupEventsByCategory,
  toCustomHeaderRows,
  validateCustomHeaderEntries,
  type CustomHeaderRow,
} from '../openPlatformHelper';

/**
 * 出站 Webhook 订阅端点新建与编辑抽屉（660px）：
 * 支持可选弱关联开放应用、多选服务端事件目录并即时预览示例载荷、自定义非保留 HTTP 请求头，
 * 以及超时毫秒与最大重试次数配置。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenWebhookFormDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 操作模式（create=新建订阅，edit=编辑订阅）。 */
  mode: 'create' | 'edit';
  /** 编辑模式目标订阅端点主键。 */
  webhookId?: string;
  /** 服务端注册的可订阅事件目录。 */
  eventTypes: readonly OpenWebhookEventDefinition[];
  /** 事件目录加载状态。 */
  eventTypesLoading?: boolean;
  /** 当前租户开放应用候选清单（可留空作为独立订阅）。 */
  appOptions: readonly OpenAppVO[];
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'created', secret: OpenWebhookSecretCreatedVO): void;
  (e: 'saved'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const loadedDetail = ref<OpenWebhookVO | null>(null);
const previewEventType = ref<string>('');

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

interface OpenWebhookFormState {
  webhookName: string;
  appId: string;
  targetUrl: string;
  subscribedEvents: string[];
  customHeaderRows: CustomHeaderRow[];
  timeoutMs: number;
  maxRetries: number;
  remark: string;
}

const form = reactive<OpenWebhookFormState>({
  webhookName: '',
  appId: '',
  targetUrl: '',
  subscribedEvents: [],
  customHeaderRows: [],
  timeoutMs: DEFAULT_WEBHOOK_TIMEOUT_MS,
  maxRetries: DEFAULT_WEBHOOK_MAX_RETRIES,
  remark: '',
});

const groupedEvents = computed(() => groupEventsByCategory(props.eventTypes));
const drawerTitle = computed<string>(() =>
  props.mode === 'create' ? '新建 Webhook 订阅' : '编辑 Webhook 订阅',
);

const previewEventDefinition = computed<OpenWebhookEventDefinition | undefined>(() => {
  if (props.eventTypes.length === 0) {
    return undefined;
  }
  const target =
    previewEventType.value ||
    form.subscribedEvents[0] ||
    props.eventTypes[0]?.eventType ||
    '';
  return props.eventTypes.find(item => item.eventType === target) ?? props.eventTypes[0];
});

const formRules: FormRules<OpenWebhookFormState> = {
  webhookName: [
    { required: true, message: '请输入订阅名称', trigger: 'blur' },
    { max: 120, message: '订阅名称长度不能超过 120 个字符', trigger: 'blur' },
  ],
  targetUrl: [
    { required: true, message: '请输入回调目标 URL', trigger: 'blur' },
    { max: 512, message: '回调目标 URL 不能超过 512 个字符', trigger: 'blur' },
    {
      validator: (_rule, value: string | undefined, callback) => {
        const trimmed = value?.trim() ?? '';
        if (!trimmed) {
          callback();
          return;
        }
        if (!/^https?:\/\/\S+$/i.test(trimmed)) {
          callback(new Error('回调地址须以 http:// 或 https:// 开头'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  subscribedEvents: [
    {
      type: 'array',
      required: true,
      min: 1,
      message: '请至少选择一个订阅事件类型',
      trigger: 'change',
    },
  ],
  customHeaderRows: [
    {
      validator: (_rule, _value, callback) => {
        const check = validateCustomHeaderEntries(form.customHeaderRows);
        if (!check.valid) {
          callback(new Error(check.message ?? '自定义请求头不合法'));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  remark: [{ max: 500, message: '备注长度不能超过 500 个字符', trigger: 'blur' }],
};

function addCustomHeaderRow(): void {
  if (form.customHeaderRows.length >= MAX_CUSTOM_HEADER_COUNT) {
    ElMessage.warning(`最多支持配置 ${MAX_CUSTOM_HEADER_COUNT} 个自定义请求头`);
    return;
  }
  form.customHeaderRows.push({ key: '', value: '' });
}

function removeCustomHeaderRow(index: number): void {
  form.customHeaderRows.splice(index, 1);
}

function syncPreviewEvent(preferred?: string): void {
  if (preferred && props.eventTypes.some(item => item.eventType === preferred)) {
    previewEventType.value = preferred;
    return;
  }
  const firstSelected = form.subscribedEvents[0];
  if (firstSelected) {
    previewEventType.value = firstSelected;
    return;
  }
  previewEventType.value = props.eventTypes[0]?.eventType ?? '';
}

function resetForm(): void {
  resetDialogState();
  loadedDetail.value = null;
  form.webhookName = '';
  form.appId = '';
  form.targetUrl = '';
  form.subscribedEvents = [];
  form.customHeaderRows = [];
  form.timeoutMs = DEFAULT_WEBHOOK_TIMEOUT_MS;
  form.maxRetries = DEFAULT_WEBHOOK_MAX_RETRIES;
  form.remark = '';
  previewEventType.value = '';
  formRef.value?.clearValidate();
}

async function prepareForm(): Promise<void> {
  resetForm();
  if (props.mode === 'create') {
    const firstEvent = props.eventTypes[0]?.eventType;
    if (firstEvent) {
      form.subscribedEvents = [firstEvent];
    }
    syncPreviewEvent();
    return;
  }
  const targetId = props.webhookId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getOpenWebhookDetail(targetId),
    onLoaded: detail => {
      loadedDetail.value = detail;
      form.webhookName = detail.webhookName ?? '';
      form.appId = detail.appId ?? '';
      form.targetUrl = detail.targetUrl ?? '';
      form.subscribedEvents = [...(detail.subscribedEvents ?? [])];
      form.customHeaderRows = toCustomHeaderRows(detail.customHeaders);
      form.timeoutMs = detail.timeoutMs || DEFAULT_WEBHOOK_TIMEOUT_MS;
      form.maxRetries = detail.maxRetries ?? DEFAULT_WEBHOOK_MAX_RETRIES;
      form.remark = detail.remark ?? '';
      syncPreviewEvent();
    },
    errorFallback: '加载 Webhook 订阅详情失败，请关闭重试',
  });
}

async function handleBeforeConfirm(): Promise<boolean> {
  if (!detailReady.value || detailLoadFailed.value) {
    return false;
  }
  submitError.value = '';
  const headerCheck = validateCustomHeaderEntries(form.customHeaderRows);
  if (!headerCheck.valid) {
    submitError.value = headerCheck.message ?? '自定义请求头不合法';
    return false;
  }

  const trimmedAppId = form.appId.trim();
  const trimmedRemark = form.remark.trim();
  const payload: OpenWebhookCreateRequest & OpenWebhookUpdateRequest = {
    appId: trimmedAppId || null,
    webhookName: form.webhookName.trim(),
    targetUrl: form.targetUrl.trim(),
    subscribedEvents: [...form.subscribedEvents],
    customHeaders:
      headerCheck.headers && Object.keys(headerCheck.headers).length > 0
        ? headerCheck.headers
        : undefined,
    timeoutMs: form.timeoutMs,
    maxRetries: form.maxRetries,
    remark: trimmedRemark || undefined,
  };

  try {
    if (props.mode === 'create') {
      const created = await createOpenWebhook(payload);
      emit('created', created);
      return true;
    }
    const targetId = props.webhookId?.trim();
    if (!targetId) {
      return false;
    }
    await updateOpenWebhook(targetId, payload);
    ElMessage.success('已更新 Webhook 订阅配置');
    emit('saved');
    return true;
  } catch (error) {
    recordSubmitError(
      error,
      props.mode === 'create' ? '创建 Webhook 订阅失败，请检查配置' : '保存 Webhook 订阅失败，请检查配置',
    );
    return false;
  }
}

watch(
  () => [props.modelValue, props.mode, props.webhookId] as const,
  ([opened]) => {
    if (opened) {
      void prepareForm();
    }
  },
);

watch(
  () => form.subscribedEvents,
  events => {
    if (events.length > 0 && !events.includes(previewEventType.value)) {
      syncPreviewEvent(events[0]);
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="drawerTitle"
    size="660px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="open-webhook-form-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="open-webhook-form-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

      <template v-else>
        <div
          v-if="mode === 'edit' && loadedDetail"
          data-testid="open-webhook-form-readonly-meta"
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
        >
          <span>
            脱敏签名密钥：
            <code class="font-mono-data text-ink">{{ loadedDetail.secretMasked }}</code>
          </span>
          <el-tag size="small" type="info" effect="plain">
            连续失败 {{ loadedDetail.consecutiveFailures }} · 熔断跳过 {{ loadedDetail.skippedCount }}
          </el-tag>
        </div>

        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :validate-on-rule-change="false"
          label-width="116px"
        >
          <el-form-item label="订阅名称" prop="webhookName">
            <el-input
              v-model="form.webhookName"
              data-testid="open-webhook-name-input"
              maxlength="120"
              clearable
              placeholder="例如：用户生命周期回调通知"
            />
          </el-form-item>

          <el-form-item label="关联开放应用" prop="appId">
            <el-select
              v-model="form.appId"
              data-testid="open-webhook-app-select"
              clearable
              filterable
              class="w-full"
              placeholder="留空则作为独立订阅（可选弱关联本租户应用）"
            >
              <el-option
                v-for="app in appOptions"
                :key="app.id"
                :label="`${app.appName} (${app.appKey})`"
                :value="app.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="回调地址" prop="targetUrl">
            <div class="flex w-full flex-col gap-1">
              <el-input
                v-model="form.targetUrl"
                data-testid="open-webhook-url-input"
                maxlength="512"
                clearable
                placeholder="https://example.com/webhooks/solid"
              />
              <span class="text-xs text-ink-secondary">
                投递时强制执行全链路 SSRF 防护与 DNS Pinning，生产环境仅允许公网 HTTPS 端点。
              </span>
            </div>
          </el-form-item>

          <el-form-item label="订阅事件" prop="subscribedEvents">
            <div class="flex w-full flex-col gap-2">
              <el-skeleton v-if="eventTypesLoading" :rows="3" animated />
              <el-alert
                v-else-if="groupedEvents.length === 0"
                type="info"
                :closable="false"
                show-icon
                title="暂未加载到服务端注册的事件目录，请刷新后重试"
              />
              <el-checkbox-group
                v-else
                v-model="form.subscribedEvents"
                data-testid="open-webhook-events-group"
                class="flex flex-col gap-2"
              >
                <div
                  v-for="group in groupedEvents"
                  :key="group.group"
                  class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-2.5"
                >
                  <div class="mb-1.5 text-xs font-medium text-ink-secondary">
                    {{ group.group }}
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <div
                      v-for="evt in group.items"
                      :key="evt.eventType"
                      class="flex items-start justify-between gap-2"
                    >
                      <el-checkbox :value="evt.eventType" class="!mr-0 !h-auto items-start">
                        <div class="flex flex-col leading-snug">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-[13px] text-ink">{{ evt.label }}</span>
                            <code
                              class="rounded bg-surface px-1.5 py-0.5 font-mono-data text-[11px] text-ink-secondary"
                            >
                              {{ evt.eventType }}
                            </code>
                          </div>
                          <span
                            v-if="evt.description"
                            class="text-xs text-ink-secondary whitespace-normal"
                          >
                            {{ evt.description }}
                          </span>
                        </div>
                      </el-checkbox>
                      <el-button
                        type="primary"
                        link
                        size="small"
                        class="shrink-0"
                        @click="syncPreviewEvent(evt.eventType)"
                      >
                        预览载荷
                      </el-button>
                    </div>
                  </div>
                </div>
              </el-checkbox-group>

              <div
                v-if="previewEventDefinition"
                data-testid="open-webhook-event-sample-preview"
                class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-2.5"
              >
                <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-medium text-ink">
                    样例载荷预览：{{ previewEventDefinition.label }}
                    <code class="ml-1 font-mono-data text-ink-secondary">
                      ({{ previewEventDefinition.eventType }})
                    </code>
                  </span>
                  <el-select
                    v-if="eventTypes.length > 1"
                    v-model="previewEventType"
                    size="small"
                    class="!w-48"
                    aria-label="切换预览事件"
                  >
                    <el-option
                      v-for="evt in eventTypes"
                      :key="evt.eventType"
                      :label="evt.eventType"
                      :value="evt.eventType"
                    />
                  </el-select>
                </div>
                <pre
                  class="m-0 max-h-40 overflow-auto rounded-[var(--solid-radius-sm)] border border-border bg-surface p-2 font-mono-data text-xs leading-relaxed whitespace-pre-wrap break-all text-ink"
                >{{ formatJsonPretty(previewEventDefinition.samplePayload) }}</pre>
              </div>
            </div>
          </el-form-item>

          <el-form-item label="自定义请求头" prop="customHeaderRows">
            <div class="flex w-full flex-col gap-2">
              <div
                v-for="(headerRow, idx) in form.customHeaderRows"
                :key="idx"
                class="flex items-center gap-2"
              >
                <el-input
                  v-model="headerRow.key"
                  placeholder="Header 键名（如 X-Partner-Env）"
                  clearable
                />
                <el-input
                  v-model="headerRow.value"
                  placeholder="Header 键值"
                  clearable
                />
                <el-button
                  type="danger"
                  link
                  :icon="Delete"
                  aria-label="删除请求头行"
                  @click="removeCustomHeaderRow(idx)"
                />
              </div>
              <div class="flex items-center justify-between gap-2">
                <el-button
                  data-testid="open-webhook-add-header-btn"
                  size="small"
                  plain
                  :icon="Plus"
                  @click="addCustomHeaderRow"
                >
                  添加自定义请求头
                </el-button>
                <span class="text-xs text-ink-secondary">
                  禁止覆盖 Host、Authorization、X-Webhook-* 等保留头
                </span>
              </div>
            </div>
          </el-form-item>

          <el-row :gutter="12">
            <el-col :span="12">
              <el-form-item label="读取超时 (ms)" prop="timeoutMs">
                <el-input-number
                  v-model="form.timeoutMs"
                  data-testid="open-webhook-timeout-input"
                  :min="MIN_WEBHOOK_TIMEOUT_MS"
                  :max="MAX_WEBHOOK_TIMEOUT_MS"
                  :step="500"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item label="最大重试次数" prop="maxRetries">
                <el-input-number
                  v-model="form.maxRetries"
                  data-testid="open-webhook-retries-input"
                  :min="0"
                  :max="5"
                  :step="1"
                  controls-position="right"
                  class="w-full"
                />
              </el-form-item>
            </el-col>
          </el-row>

          <el-form-item label="备注说明" prop="remark">
            <el-input
              v-model="form.remark"
              data-testid="open-webhook-remark-input"
              type="textarea"
              :rows="2"
              maxlength="500"
              show-word-limit
              placeholder="可选，记录接收端负责人或签名校验说明"
            />
          </el-form-item>
        </el-form>
      </template>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">取消</el-button>
      <el-button
        data-testid="open-webhook-form-submit"
        type="primary"
        :loading="loading"
        :disabled="detailLoading || detailLoadFailed"
        @click="confirm"
      >
        {{ mode === 'create' ? '创建订阅并签发密钥' : '保存修改' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
