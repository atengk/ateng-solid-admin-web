<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Promotion, Refresh, RefreshRight, View } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDrawer,
  AtengQueryForm,
  AtengTable,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  DEFAULT_RANGE_PICKER_TIME,
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  resetQueryDateRange,
} from '@/utils/dateRange';
import {
  getMessageLogDetail,
  getMessageLogPage,
  resendMessageLog,
  type MessageLogDetailVO,
  type MessageLogPageItemVO,
  type MessageLogPageQuery,
} from '../api/message';
import {
  CHANNEL_TYPE_OPTIONS,
  LOG_IS_TEST_OPTIONS,
  LOG_STATUS_OPTIONS,
  MAX_RESEND_ATTEMPTS,
  MESSAGE_PERMS,
  formatDurationMs,
  resolveChannelTypeMeta,
  resolveLogStatusMeta,
  resolveReceiverTypeLabel,
} from '../messageHelper';

/**
 * 消息发送台账审计与不可变重发页签（Tab 3）：
 * 支持多维条件检索、仅渲染脱敏收件人/正文截断摘要与重发链状态，
 * 并在满足正式失败且未闭环条件时开放二次确认的 CAS 不可变人工重发。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageLogTab' });

defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'open-send'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-message-logs';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'batchId', 'channelCode', 'bizType'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const canSend = computed<boolean>(() => authStore.hasPermission(MESSAGE_PERMS.SEND));

const pagination = usePagination<MessageLogPageItemVO, MessageLogPageQuery>(
  params => getMessageLogPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      batchId: undefined,
      channelType: undefined,
      templateCode: undefined,
      status: undefined,
      isTest: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createDateTimeRangeBinding(pagination.query);
const timeShortcuts = buildDateTimeShortcuts();

const detailDrawerVisible = ref<boolean>(false);
const detail = ref<MessageLogDetailVO | null>(null);
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

function asLogRow(row: unknown): MessageLogPageItemVO {
  return row as MessageLogPageItemVO;
}

function handleQueryReset(): void {
  resetQueryDateRange(pagination.query);
}

async function openDetailDrawer(row: MessageLogPageItemVO): Promise<void> {
  detail.value = null;
  resetDialogState();
  detailDrawerVisible.value = true;
  await runDetailLoad({
    loader: () => getMessageLogDetail(row.id),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载发送台账详情失败，请稍后重试',
  });
}

function handleDetailClosed(): void {
  detail.value = null;
  resetDialogState();
}

async function handleResendLog(row: MessageLogPageItemVO): Promise<void> {
  if (!row.canResend || !canSend.value) {
    return;
  }
  await runConfirmedAction({
    title: '不可变人工重发确认',
    message: `确认使用当前最新启用渠道配置向【${row.receiverMasked}】重新发送消息吗？本次重发将追加一条新台账记录而不会覆写原日志（单条失败链最多重发 ${MAX_RESEND_ATTEMPTS} 次）。`,
    confirmButtonText: '确认立即重发',
    successMessage: '已提交不可变重发并生成新台账记录',
    errorFallback: '重发消息失败，请确认目标渠道状态正常后重试',
    execute: async () => {
      const created = await resendMessageLog(row.id);
      if (created.status === 'FAILED' && created.errorMessage) {
        ElMessage.warning(`重发已记录但网关返回失败：${created.errorMessage}`);
      }
      if (detailDrawerVisible.value && detail.value?.id === row.id) {
        detail.value = created;
      }
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

defineExpose({
  refresh: () => pagination.refresh(),
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      :pagination="pagination"
      data-testid="message-log-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无消息发送台账记录"
      search-empty-description="未检索到匹配的消息发送记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item label="批次号" prop="batchId">
            <el-input
              v-model="pagination.query.batchId"
              clearable
              class="font-mono-data"
              placeholder="请输入批次号"
            />
          </el-form-item>

          <el-form-item label="通道类型" prop="channelType">
            <el-select v-model="pagination.query.channelType" clearable placeholder="全部通道">
              <el-option
                v-for="item in CHANNEL_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="模板编码" prop="templateCode">
            <el-input
              v-model="pagination.query.templateCode"
              clearable
              class="font-mono-data"
              placeholder="请输入模板编码"
            />
          </el-form-item>

          <el-form-item label="发送状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in LOG_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="发送性质" prop="isTest">
            <el-select v-model="pagination.query.isTest" clearable placeholder="全部类型">
              <el-option
                v-for="item in LOG_IS_TEST_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="发送时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="DEFAULT_RANGE_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="MESSAGE_PERMS.SEND"
          type="primary"
          :icon="Promotion"
          @click="emit('open-send')"
        >
          手动发信 / 试发
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="台账 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asLogRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="batchId" label="发送批次号" width="156" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asLogRow(row).batchId }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="发送时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asLogRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="通道"
        width="112"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveChannelTypeMeta(asLogRow(row).channelType).tagType"
            :effect="resolveChannelTypeMeta(asLogRow(row).channelType).effect"
          >
            {{ resolveChannelTypeMeta(asLogRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="channelCode" label="渠道编码" width="120" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asLogRow(row).channelCode || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="templateCode" label="模板编码" min-width="128" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">
            {{ asLogRow(row).templateCode || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="receiverMasked"
        label="收件目标(脱敏)"
        min-width="140"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asLogRow(row).receiverMasked }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="renderedSubject"
        label="主题 / 标题"
        min-width="140"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="text-xs text-ink-regular">{{ asLogRow(row).renderedSubject || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="98"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveLogStatusMeta(asLogRow(row).status).tagType"
            :effect="resolveLogStatusMeta(asLogRow(row).status).effect"
          >
            {{ resolveLogStatusMeta(asLogRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="isTest" label="性质" width="72" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asLogRow(row).isTest === 1 ? 'info' : 'primary'"
            effect="plain"
          >
            {{ asLogRow(row).isTest === 1 ? '试发' : '正式' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="retryCount" label="重发次数" width="92" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asLogRow(row).retryCount }}/{{ MAX_RESEND_ATTEMPTS }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="durationMs" label="耗时" width="82" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ formatDurationMs(asLogRow(row).durationMs) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="bizType" label="业务类型" width="110" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asLogRow(row).bizType || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="128" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-message-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              :data-testid="`message-log-detail-btn-${asLogRow(row).id}`"
              type="primary"
              link
              size="small"
              :icon="View"
              @click="openDetailDrawer(asLogRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="asLogRow(row).canResend"
              v-permission="MESSAGE_PERMS.SEND"
              :data-testid="`message-log-resend-btn-${asLogRow(row).id}`"
              type="warning"
              link
              size="small"
              :icon="RefreshRight"
              @click="handleResendLog(asLogRow(row))"
            >
              重发
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AtengDrawer
      v-model="detailDrawerVisible"
      title="发送台账审计详情"
      size="640px"
      :show-confirm="false"
      cancel-text="关闭"
      @closed="handleDetailClosed"
    >
      <div data-testid="message-log-detail-drawer" class="flex flex-col gap-3">
        <FormErrorBanner :message="submitError" test-id="message-log-detail-error" />

        <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

        <div v-else-if="detail" class="flex flex-col gap-3">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="台账 ID">
              <span class="font-mono-data text-xs">{{ detail.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="批次号">
              <span class="font-mono-data text-xs">{{ detail.batchId }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="根日志 ID">
              <span class="font-mono-data text-xs">{{ detail.rootLogId }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="重发来源 ID">
              <span class="font-mono-data text-xs">{{ detail.retryFromLogId || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="通道与渠道">
              <span>
                {{ resolveChannelTypeMeta(detail.channelType).label }} ·
                {{ detail.channelCode || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="渠道归属租户">
              <span class="font-mono-data text-xs">
                {{ detail.channelTenantId === '0' ? '平台共享 (0)' : detail.channelTenantId || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="模板编码">
              <span class="font-mono-data text-xs">{{ detail.templateCode || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="收件目标(脱敏)">
              <span class="font-mono-data text-xs">
                {{ resolveReceiverTypeLabel(detail.receiverType) }} · {{ detail.receiverMasked }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="发送状态">
              <el-tag
                size="small"
                :type="resolveLogStatusMeta(detail.status).tagType"
                :effect="resolveLogStatusMeta(detail.status).effect"
              >
                {{ resolveLogStatusMeta(detail.status).label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="重发链状态">
              <span class="tabular-nums text-xs">
                已重发 {{ detail.retryCount }}/{{ MAX_RESEND_ATTEMPTS }} ·
                {{ detail.retryResolved === 1 ? '已闭环' : detail.canResend ? '允许重发' : '不可重发' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="三方回执 ID">
              <span class="font-mono-data text-xs">{{ detail.providerMsgId || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="投递耗时">
              <span class="tabular-nums text-xs">{{ formatDurationMs(detail.durationMs) }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="TraceId">
              <span class="font-mono-data text-xs">{{ detail.traceId || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="发送时间">
              <span class="tabular-nums text-xs">{{ detail.createTime }}</span>
            </el-descriptions-item>
            <el-descriptions-item v-if="detail.renderedSubject" :span="2" label="渲染主题">
              <span>{{ detail.renderedSubject }}</span>
            </el-descriptions-item>
          </el-descriptions>

          <div
            v-if="detail.errorMessage || detail.errorCode"
            class="rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] p-3 text-xs"
          >
            <div class="mb-1 font-semibold text-[var(--solid-danger)]">
              失败原因摘要（已脱敏）{{ detail.errorCode ? ` [${detail.errorCode}]` : '' }}
            </div>
            <pre class="m-0 whitespace-pre-wrap break-words font-sans text-ink">{{
              detail.errorMessage || '网关调用异常'
            }}</pre>
          </div>

          <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
            <div class="mb-1.5 text-xs font-medium text-ink-secondary">
              渲染正文截断摘要（纯文本只读展示）
            </div>
            <pre
              v-if="detail.renderedSnippet"
              data-testid="message-log-detail-snippet"
              class="m-0 max-h-60 overflow-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink"
            >{{ detail.renderedSnippet }}</pre>
            <span v-else class="text-xs text-ink-secondary">无正文摘要</span>
          </div>
        </div>
      </div>
    </AtengDrawer>
  </div>
</template>

<style scoped>
.ext-message-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
