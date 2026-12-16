<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag,
  type FormInstance,
  type FormRules,
} from 'element-plus';
import { MagicStick, Promotion } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getMessageRecipientUsers,
  sendManualMessage,
  type MessageChannelOptionVO,
  type MessageManualSendRequest,
  type MessageRecipientUserVO,
  type MessageSendResult,
  type MessageTemplateOptionVO,
} from '../api/message';
import {
  MAX_SEND_RECEIVERS,
  isRobotChannelType,
  parseExplicitReceivers,
  resolveChannelTypeMeta,
  resolveContentTypeMeta,
  resolveSendStatusMeta,
} from '../messageHelper';

/**
 * 统一手动发信与试发抽屉（640px）：
 * 依据所选模板动态生成变量表单与示例默认值填充，支持显式地址输入与零 PII 内部在职用户选人（上限 100），
 * 并在试发态强制禁用 @all，提交后在抽屉内即时展示脱敏批次投递明细回执。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageSendDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 可选预选模板主键。 */
  initialTemplateId?: string;
  /** 当前租户启用态模板下拉选项。 */
  templateOptions: readonly MessageTemplateOptionVO[];
  /** 当前租户启用态渠道下拉选项。 */
  channelOptions: readonly MessageChannelOptionVO[];
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'sent'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const submitError = ref<string>('');
const sendResult = ref<MessageSendResult | null>(null);

const recipientOptions = ref<MessageRecipientUserVO[]>([]);
const recipientLoading = ref<boolean>(false);

interface SendFormState {
  templateId: string;
  channelId: string;
  isTest: boolean;
  explicitReceiversText: string;
  selectedUserIds: string[];
  mentionMobilesText: string;
  mentionUserIdsText: string;
  mentionAll: boolean;
  bizType: string;
  bizId: string;
  variables: Record<string, string>;
}

const form = reactive<SendFormState>({
  templateId: '',
  channelId: '',
  isTest: true,
  explicitReceiversText: '',
  selectedUserIds: [],
  mentionMobilesText: '',
  mentionUserIdsText: '',
  mentionAll: false,
  bizType: '',
  bizId: '',
  variables: {},
});

const formRules: FormRules<SendFormState> = {
  templateId: [{ required: true, message: '请选择消息模板', trigger: 'change' }],
};

const selectedTemplate = computed<MessageTemplateOptionVO | undefined>(() =>
  props.templateOptions.find(item => item.id === form.templateId),
);

const isRobot = computed<boolean>(() =>
  isRobotChannelType(selectedTemplate.value?.channelType),
);

const filteredChannelOptions = computed<MessageChannelOptionVO[]>(() => {
  const channelType = selectedTemplate.value?.channelType;
  if (!channelType) {
    return [];
  }
  return props.channelOptions.filter(item => item.channelType === channelType);
});

const explicitReceivers = computed<string[]>(() =>
  parseExplicitReceivers(form.explicitReceiversText),
);

const totalReceiverCount = computed<number>(
  () => explicitReceivers.value.length + form.selectedUserIds.length,
);

const isOverReceiverLimit = computed<boolean>(
  () => totalReceiverCount.value > MAX_SEND_RECEIVERS,
);

const allowMentionAllActive = computed<boolean>(
  () => isRobot.value && !form.isTest && selectedTemplate.value?.allowMentionAll === 1,
);

function formatRecipientLabel(user: MessageRecipientUserVO): string {
  const displayName = user.nickname?.trim() || user.username;
  const accountPart = user.username ? `${displayName} (${user.username})` : displayName;
  return user.deptName?.trim() ? `${accountPart} · ${user.deptName.trim()}` : accountPart;
}

function clearVariables(): void {
  for (const key of Object.keys(form.variables)) {
    delete form.variables[key];
  }
}

function initVariablesFromTemplate(tpl?: MessageTemplateOptionVO): void {
  clearVariables();
  if (!tpl) {
    return;
  }
  for (const item of tpl.variableSchema) {
    form.variables[item.key] = item.defaultValue ?? '';
  }
}

function fillExampleValues(): void {
  const tpl = selectedTemplate.value;
  if (!tpl) {
    return;
  }
  for (const item of tpl.variableSchema) {
    if (item.exampleValue) {
      form.variables[item.key] = item.exampleValue;
    } else if (item.defaultValue) {
      form.variables[item.key] = item.defaultValue;
    }
  }
}

async function handleSearchRecipients(keyword = ''): Promise<void> {
  if (isRobot.value) {
    return;
  }
  recipientLoading.value = true;
  try {
    const fetched = await getMessageRecipientUsers(keyword, 50);
    // 保留已选用户的展示摘要，避免多次检索时 tag 回退成裸 ID
    const selectedMap = new Map<string, MessageRecipientUserVO>();
    for (const opt of recipientOptions.value) {
      if (form.selectedUserIds.includes(opt.userId)) {
        selectedMap.set(opt.userId, opt);
      }
    }
    for (const opt of fetched) {
      selectedMap.set(opt.userId, opt);
    }
    recipientOptions.value = Array.from(selectedMap.values());
  } catch {
    // 忽略远程下拉瞬时错误，保留当前候选
  } finally {
    recipientLoading.value = false;
  }
}

function resetForm(): void {
  submitError.value = '';
  sendResult.value = null;
  form.templateId = '';
  form.channelId = '';
  form.isTest = true;
  form.explicitReceiversText = '';
  form.selectedUserIds = [];
  form.mentionMobilesText = '';
  form.mentionUserIdsText = '';
  form.mentionAll = false;
  form.bizType = '';
  form.bizId = '';
  clearVariables();
  recipientOptions.value = [];
  formRef.value?.clearValidate();
}

function prepareForm(): void {
  resetForm();
  const initialId = props.initialTemplateId?.trim();
  if (initialId && props.templateOptions.some(item => item.id === initialId)) {
    form.templateId = initialId;
  } else if (props.templateOptions.length === 1 && props.templateOptions[0]) {
    form.templateId = props.templateOptions[0].id;
  }
  initVariablesFromTemplate(selectedTemplate.value);
  if (selectedTemplate.value && !isRobotChannelType(selectedTemplate.value.channelType)) {
    void handleSearchRecipients('');
  }
}

function handleTemplateChange(nextTemplateId: string): void {
  form.templateId = nextTemplateId;
  form.channelId = '';
  form.mentionAll = false;
  sendResult.value = null;
  submitError.value = '';
  initVariablesFromTemplate(selectedTemplate.value);
  if (selectedTemplate.value && !isRobotChannelType(selectedTemplate.value.channelType)) {
    void handleSearchRecipients('');
  }
}

watch(
  () => form.isTest,
  isTestVal => {
    if (isTestVal) {
      form.mentionAll = false;
    }
  },
);

watch(
  () => [props.modelValue, props.initialTemplateId] as const,
  ([opened]) => {
    if (opened) {
      prepareForm();
    }
  },
);

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  sendResult.value = null;

  const tpl = selectedTemplate.value;
  if (!tpl) {
    submitError.value = '请先选择消息模板';
    return false;
  }

  if (isRobot.value) {
    if (form.mentionAll && (form.isTest || tpl.allowMentionAll !== 1)) {
      submitError.value = form.isTest
        ? '试发模式禁止触发 @所有人 全员提醒'
        : '当前消息模板未授权允许 @所有人';
      return false;
    }
  } else {
    if (totalReceiverCount.value === 0) {
      submitError.value =
        tpl.channelType === 'SMS'
          ? '请至少填写一个接收手机号或选择系统内部用户'
          : '请至少填写一个接收邮箱或选择系统内部用户';
      return false;
    }
    if (isOverReceiverLimit.value) {
      submitError.value = `单批发送目标总人数不能超过 ${MAX_SEND_RECEIVERS} 人`;
      return false;
    }
  }

  const variablesPayload: Record<string, string> = {};
  for (const item of tpl.variableSchema) {
    const val = form.variables[item.key] ?? '';
    const trimmed = val.trim();
    if (item.required !== false && !trimmed && !item.defaultValue?.trim()) {
      submitError.value = `请填写模板必填变量：${item.label || item.key} (${item.key})`;
      return false;
    }
    if (val !== '') {
      variablesPayload[item.key] = val;
    }
  }

  const payload: MessageManualSendRequest = {
    templateId: tpl.id,
    channelId: form.channelId.trim() || null,
    isTest: form.isTest,
    variables: variablesPayload,
    bizType: form.bizType.trim() || null,
    bizId: form.bizId.trim() || null,
    ...(isRobot.value
      ? {
          mentionMobiles: parseExplicitReceivers(form.mentionMobilesText),
          mentionUserIds: parseExplicitReceivers(form.mentionUserIdsText),
          mentionAll: allowMentionAllActive.value ? form.mentionAll : false,
        }
      : {
          receivers: explicitReceivers.value,
          userIds: [...form.selectedUserIds],
        }),
  };

  try {
    const res = await sendManualMessage(payload);
    sendResult.value = res;
    if (res.status === 'SUCCESS') {
      ElMessage.success(form.isTest ? '试发消息已送达' : '消息发送成功');
    } else if (res.status === 'PARTIAL_SUCCESS') {
      ElMessage.warning(`部分目标发送成功（成功 ${res.successCount} / 总计 ${res.totalCount}）`);
    } else {
      ElMessage.warning('发信已完成处理，请查看下方逐目标脱敏回执明细');
    }
    emit('sent');
    // 保留抽屉展示批次脱敏明细回执，由操作员审阅后点击关闭
    return false;
  } catch (error) {
    submitError.value = resolveContextualErrorMessage(error, '发送消息失败，请检查配置与接收目标');
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(submitError.value);
    }
    return false;
  }
}
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="发送 / 试发消息"
    size="640px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="message-send-drawer" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="message-send-form-error" />

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :validate-on-rule-change="false"
        label-width="116px"
      >
        <el-form-item label="消息模板" prop="templateId">
          <el-select
            v-model="form.templateId"
            data-testid="message-send-template-select"
            filterable
            class="w-full"
            placeholder="请选择启用态消息模板"
            @change="val => handleTemplateChange(String(val || ''))"
          >
            <el-option
              v-for="tpl in props.templateOptions"
              :key="tpl.id"
              :label="`${tpl.templateName} (${tpl.templateCode})`"
              :value="tpl.id"
            />
          </el-select>
        </el-form-item>

        <div
          v-if="selectedTemplate"
          class="mb-3 flex flex-wrap items-center gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-secondary"
        >
          <span>通道：</span>
          <el-tag
            size="small"
            :type="resolveChannelTypeMeta(selectedTemplate.channelType).tagType"
            :effect="resolveChannelTypeMeta(selectedTemplate.channelType).effect"
          >
            {{ resolveChannelTypeMeta(selectedTemplate.channelType).label }}
          </el-tag>
          <span>体裁：</span>
          <el-tag
            size="small"
            :type="resolveContentTypeMeta(selectedTemplate.contentType).tagType"
            :effect="resolveContentTypeMeta(selectedTemplate.contentType).effect"
          >
            {{ resolveContentTypeMeta(selectedTemplate.contentType).label }}
          </el-tag>
          <span v-if="selectedTemplate.providerTemplateId" class="font-mono-data">
            厂商模板：{{ selectedTemplate.providerTemplateId }}
          </span>
        </div>

        <el-form-item label="覆盖发信渠道" prop="channelId">
          <el-select
            v-model="form.channelId"
            clearable
            class="w-full"
            placeholder="留空按模板绑定 > 租户默认 > 受控平台兜底路由"
          >
            <el-option
              v-for="ch in filteredChannelOptions"
              :key="ch.id"
              :label="`${ch.channelName} (${ch.channelCode})`"
              :value="ch.id"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="发送性质" prop="isTest">
          <div class="flex flex-col gap-1">
            <el-switch
              v-model="form.isTest"
              data-testid="message-send-is-test-switch"
              active-text="管理台试发（is_test=1，禁止重发与 @all）"
              inactive-text="正式业务发信（失败可重发）"
              aria-label="切换试发或正式发送"
            />
          </div>
        </el-form-item>

        <template v-if="selectedTemplate">
          <template v-if="isRobot">
            <el-alert
              type="info"
              :closable="false"
              show-icon
              class="mb-3"
              title="群机器人按渠道配置的群 Webhook 自动推送，无需填写个人手机或邮箱。"
            />

            <el-form-item label="@提醒手机号">
              <el-input
                v-model="form.mentionMobilesText"
                clearable
                placeholder="可选，多个手机号用逗号或换行分隔"
              />
            </el-form-item>

            <el-form-item label="@提醒用户ID">
              <el-input
                v-model="form.mentionUserIdsText"
                clearable
                placeholder="可选，多个平台 UserId 用逗号或换行分隔"
              />
            </el-form-item>

            <el-form-item label="@所有人">
              <div class="flex items-center gap-2">
                <el-switch
                  v-model="form.mentionAll"
                  data-testid="message-send-mention-all-switch"
                  :disabled="!allowMentionAllActive"
                  aria-label="是否触发全员提醒"
                />
                <span class="text-xs text-ink-secondary">
                  {{
                    form.isTest
                      ? '试发模式强制禁用 @all'
                      : selectedTemplate.allowMentionAll !== 1
                        ? '当前模板未授权 allowMentionAll'
                        : '允许触发全员提醒'
                  }}
                </span>
              </div>
            </el-form-item>
          </template>

          <template v-else>
            <el-form-item
              :label="selectedTemplate.channelType === 'SMS' ? '显式手机号' : '显式收件邮箱'"
            >
              <el-input
                v-model="form.explicitReceiversText"
                data-testid="message-send-receivers-input"
                type="textarea"
                :rows="2"
                :placeholder="
                  selectedTemplate.channelType === 'SMS'
                    ? '输入手机号码，多个用逗号或换行分隔'
                    : '输入电子邮箱，多个用逗号或换行分隔'
                "
              />
            </el-form-item>

            <el-form-item label="内部在职用户">
              <div class="flex w-full flex-col gap-1.5">
                <el-select
                  v-model="form.selectedUserIds"
                  data-testid="message-send-user-select"
                  multiple
                  filterable
                  remote
                  reserve-keyword
                  clearable
                  :loading="recipientLoading"
                  :remote-method="handleSearchRecipients"
                  class="w-full"
                  placeholder="输入账号或昵称检索内部用户（零手机号/邮箱暴露）"
                >
                  <el-option
                    v-for="user in recipientOptions"
                    :key="user.userId"
                    :label="formatRecipientLabel(user)"
                    :value="user.userId"
                  />
                </el-select>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-ink-secondary">
                    实际联系方式由服务端后台加密解析，前端仅显示账号与部门
                  </span>
                  <span
                    data-testid="message-send-receiver-count"
                    class="tabular-nums font-medium"
                    :class="isOverReceiverLimit ? 'text-[var(--solid-danger)]' : 'text-ink-secondary'"
                  >
                    已选目标：{{ totalReceiverCount }} / {{ MAX_SEND_RECEIVERS }}
                  </span>
                </div>
              </div>
            </el-form-item>
          </template>

          <div
            v-if="selectedTemplate.variableSchema.length > 0"
            class="mb-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3"
          >
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold text-ink">模板变量参数</span>
              <el-button
                type="primary"
                link
                size="small"
                :icon="MagicStick"
                @click="fillExampleValues"
              >
                填入示例值
              </el-button>
            </div>
            <div class="flex flex-col gap-2">
              <el-form-item
                v-for="varItem in selectedTemplate.variableSchema"
                :key="varItem.key"
                :label="varItem.label || varItem.key"
                :required="varItem.required !== false"
                class="!mb-2"
              >
                <el-input
                  v-model="form.variables[varItem.key]"
                  clearable
                  :placeholder="
                    varItem.exampleValue
                      ? `示例：${varItem.exampleValue}`
                      : varItem.defaultValue
                        ? `默认：${varItem.defaultValue}`
                        : `请输入 ${varItem.key}`
                  "
                />
              </el-form-item>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            <el-form-item label="业务标签(可选)">
              <el-input v-model="form.bizType" maxlength="64" clearable placeholder="如 ORDER_ALERT" />
            </el-form-item>
            <el-form-item label="业务单号(可选)">
              <el-input v-model="form.bizId" maxlength="64" clearable placeholder="如 SO20261213001" />
            </el-form-item>
          </div>
        </template>
      </el-form>

      <section
        v-if="sendResult"
        data-testid="message-send-result"
        aria-live="polite"
        class="flex flex-col gap-2.5 rounded-[var(--solid-radius-lg)] border border-border bg-surface-subtle p-3"
      >
        <div class="flex items-center justify-between">
          <span class="text-sm font-semibold text-ink">批次发送结果</span>
          <el-tag
            size="small"
            :type="resolveSendStatusMeta(sendResult.status).tagType"
            :effect="resolveSendStatusMeta(sendResult.status).effect"
          >
            {{ resolveSendStatusMeta(sendResult.status).label }}
          </el-tag>
        </div>

        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="发送批次号">
            <span class="font-mono-data text-xs">{{ sendResult.batchId }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="投递统计">
            <span class="tabular-nums">
              成功 {{ sendResult.successCount }} / 失败 {{ sendResult.failedCount }} / 总计
              {{ sendResult.totalCount }}
            </span>
          </el-descriptions-item>
        </el-descriptions>

        <el-table
          v-if="sendResult.items.length > 0"
          :data="sendResult.items"
          border
          size="small"
          max-height="200"
        >
          <el-table-column prop="receiverMasked" label="收件目标(脱敏)" min-width="130" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="font-mono-data text-xs">{{ row.receiverMasked }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="success" label="状态" width="84" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="row.success ? 'success' : 'danger'" effect="light">
                {{ row.success ? '成功' : '失败' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="errorMessage" label="说明" min-width="150" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="text-xs text-ink-secondary">{{ row.errorMessage || '已投递' }}</span>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button @click="cancel">关闭</el-button>
      <el-button
        data-testid="message-send-submit-btn"
        type="primary"
        :icon="Promotion"
        :loading="loading"
        :disabled="!selectedTemplate"
        @click="confirm"
      >
        {{ form.isTest ? '发送测试消息' : '确认正式发送' }}
      </el-button>
    </template>
  </AtengDrawer>
</template>

<style scoped></style>
