<script setup lang="ts">
import { ref } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElFormItem,
  ElInput,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { CopyDocument, RefreshRight, View } from '@element-plus/icons-vue';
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
import {
  DEFAULT_RANGE_PICKER_TIME,
  buildDateTimeShortcuts,
  createDateTimeRangeBinding,
  resetQueryDateRange,
} from '@/utils/dateRange';
import {
  getOpenWebhookLogDetail,
  getOpenWebhookLogPage,
  replayOpenWebhookLog,
  type OpenWebhookEventDefinition,
  type OpenWebhookLogPageQuery,
  type OpenWebhookLogVO,
} from '../api/openPlatform';
import {
  OPEN_PLATFORM_PERMS,
  WEBHOOK_DELIVERY_STATUS_OPTIONS,
  WEBHOOK_LOG_TYPE_OPTIONS,
  canReplayWebhookLog,
  copyPlainText,
  formatDurationMs,
  formatJsonPretty,
  resolveDeliveryStatusMeta,
  resolveHttpStatusTagType,
} from '../openPlatformHelper';

/**
 * 出站 Webhook 投递台账与死信重放页签（Tab 4）：
 * 支持多维检索、纯文本载荷与响应片段详情抽屉（防 XSS）以及正式失败/死信记录不可变重放。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenWebhookLogTab' });

const props = defineProps<{
  /** 服务端注册的可订阅事件目录（供事件类型下拉筛选）。 */
  eventTypes: readonly OpenWebhookEventDefinition[];
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-open-platform-webhook-logs';
const DEFAULT_HIDDEN_COLUMNS = ['id'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const pagination = usePagination<OpenWebhookLogVO, OpenWebhookLogPageQuery>(
  params => getOpenWebhookLogPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      webhookId: undefined,
      eventId: undefined,
      eventType: undefined,
      deliveryStatus: undefined,
      isTest: undefined,
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createDateTimeRangeBinding(pagination.query);
const timeShortcuts = buildDateTimeShortcuts();

const detailDrawerVisible = ref<boolean>(false);
const detail = ref<OpenWebhookLogVO | null>(null);
const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

function asWebhookLogRow(row: unknown): OpenWebhookLogVO {
  return row as OpenWebhookLogVO;
}

function handleQueryReset(): void {
  resetQueryDateRange(pagination.query);
}

async function openDetailDrawer(row: OpenWebhookLogVO): Promise<void> {
  detail.value = null;
  resetDialogState();
  detailDrawerVisible.value = true;
  await runDetailLoad({
    loader: () => getOpenWebhookLogDetail(row.id),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载 Webhook 投递日志详情失败，请稍后重试',
  });
}

function handleDetailClosed(): void {
  detail.value = null;
  resetDialogState();
}

async function handleReplayLog(row: OpenWebhookLogVO): Promise<void> {
  if (!canReplayWebhookLog(row)) {
    return;
  }
  await runConfirmedAction({
    title: '重放 Webhook 投递确认',
    message: `确认使用原始事件载荷（EventId: ${row.eventId}）和最新端点双密钥配置执行不可变重放吗？重放将追加一条新投递台账记录而不会覆写原日志。`,
    confirmButtonText: '确认立即重放',
    successMessage: '已提交不可变重放，请查看新增重放投递记录',
    errorFallback: '重放 Webhook 投递失败，请检查端点状态与网络连通性',
    execute: async () => {
      const replayed = await replayOpenWebhookLog(row.id);
      if (detailDrawerVisible.value && detail.value?.id === row.id) {
        detail.value = replayed;
      }
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      :pagination="pagination"
      data-testid="open-webhook-log-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无 Webhook 出站投递记录"
      search-empty-description="未检索到匹配的 Webhook 投递记录"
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
          <el-form-item label="事件类型" prop="eventType">
            <el-select
              v-model="pagination.query.eventType"
              data-testid="open-webhook-log-query-event-type"
              clearable
              filterable
              allow-create
              placeholder="全部或输入事件类型"
            >
              <el-option
                v-for="evt in props.eventTypes"
                :key="evt.eventType"
                :label="`${evt.label} (${evt.eventType})`"
                :value="evt.eventType"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="EventId" prop="eventId">
            <el-input
              v-model="pagination.query.eventId"
              data-testid="open-webhook-log-query-event-id"
              clearable
              class="font-mono-data"
              placeholder="请输入 EventId"
            />
          </el-form-item>

          <el-form-item label="投递状态" prop="deliveryStatus">
            <el-select
              v-model="pagination.query.deliveryStatus"
              data-testid="open-webhook-log-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in WEBHOOK_DELIVERY_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="投递类型" prop="isTest">
            <el-select
              v-model="pagination.query.isTest"
              data-testid="open-webhook-log-query-is-test"
              clearable
              placeholder="全部类型"
            >
              <el-option
                v-for="item in WEBHOOK_LOG_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="触发时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              data-testid="open-webhook-log-query-time"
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

      <el-table-column prop="id" label="台账 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asWebhookLogRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="触发时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asWebhookLogRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="eventType" label="事件类型" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asWebhookLogRow(row).eventType }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="eventId" label="EventId" min-width="152" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asWebhookLogRow(row).eventId }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="targetUrlMasked"
        label="目标地址 (脱敏)"
        min-width="152"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asWebhookLogRow(row).targetUrlMasked }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="isTest" label="类型" width="76" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asWebhookLogRow(row).isTest === 1 ? 'info' : 'primary'"
            effect="plain"
          >
            {{ asWebhookLogRow(row).isTest === 1 ? '测试' : '正式' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="deliveryStatus"
        label="投递状态"
        width="102"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveDeliveryStatusMeta(asWebhookLogRow(row).deliveryStatus).tagType"
            :effect="resolveDeliveryStatusMeta(asWebhookLogRow(row).deliveryStatus).effect"
          >
            {{ resolveDeliveryStatusMeta(asWebhookLogRow(row).deliveryStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="retryCount" label="已重试" width="80" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asWebhookLogRow(row).retryCount }} / {{ asWebhookLogRow(row).maxRetries }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="httpStatus" label="HTTP" width="78" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            v-if="asWebhookLogRow(row).httpStatus"
            size="small"
            :type="resolveHttpStatusTagType(asWebhookLogRow(row).httpStatus)"
            effect="plain"
            class="tabular-nums"
          >
            {{ asWebhookLogRow(row).httpStatus }}
          </el-tag>
          <span v-else class="text-xs text-ink-secondary">--</span>
        </template>
      </el-table-column>

      <el-table-column prop="durationMs" label="耗时" width="76" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ formatDurationMs(asWebhookLogRow(row).durationMs) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-open-platform-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              :data-testid="`open-webhook-log-detail-btn-${asWebhookLogRow(row).id}`"
              type="primary"
              link
              size="small"
              :icon="View"
              @click="openDetailDrawer(asWebhookLogRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canReplayWebhookLog(asWebhookLogRow(row))"
              v-permission="OPEN_PLATFORM_PERMS.LOG"
              :data-testid="`open-webhook-log-replay-btn-${asWebhookLogRow(row).id}`"
              type="warning"
              link
              size="small"
              :icon="RefreshRight"
              @click="handleReplayLog(asWebhookLogRow(row))"
            >
              重放
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AtengDrawer
      v-model="detailDrawerVisible"
      title="Webhook 投递台账详情"
      size="760px"
      :show-confirm="false"
      cancel-text="关闭"
      @closed="handleDetailClosed"
    >
      <div data-testid="open-webhook-log-detail-drawer" class="flex flex-col gap-3">
        <FormErrorBanner :message="submitError" test-id="open-webhook-log-detail-error" />

        <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

        <div v-else-if="detail" class="flex flex-col gap-3">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="台账 ID">
              <span class="font-mono-data text-xs">{{ detail.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="投递状态">
              <el-tag
                size="small"
                :type="resolveDeliveryStatusMeta(detail.deliveryStatus).tagType"
                :effect="resolveDeliveryStatusMeta(detail.deliveryStatus).effect"
              >
                {{ resolveDeliveryStatusMeta(detail.deliveryStatus).label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="事件类型">
              <span class="font-mono-data text-xs text-ink">{{ detail.eventType }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="EventId">
              <span class="font-mono-data text-xs">{{ detail.eventId }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="投递类型">
              <el-tag size="small" :type="detail.isTest === 1 ? 'info' : 'primary'" effect="plain">
                {{ detail.isTest === 1 ? '测试推送 (is_test=1)' : '正式事件' }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="重试进度">
              <span class="tabular-nums">{{ detail.retryCount }} / {{ detail.maxRetries }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="HTTP 状态码">
              <span class="tabular-nums">{{ detail.httpStatus ?? '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="DNS 命中 IP">
              <span class="font-mono-data text-xs">{{ detail.resolvedIp || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="失败分类">
              <span class="font-mono-data text-xs">{{ detail.failureCategory || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="投递耗时">
              <span class="tabular-nums">{{ formatDurationMs(detail.durationMs) }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="下次重试时间">
              <span class="tabular-nums">{{ detail.nextRetryTime || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="重放源日志 ID">
              <span class="font-mono-data text-xs">{{ detail.replayFromLogId || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item :span="2" label="目标地址 (脱敏)">
              <span class="font-mono-data text-xs break-all">{{ detail.targetUrlMasked }}</span>
            </el-descriptions-item>
            <el-descriptions-item :span="2" label="TraceId">
              <span class="font-mono-data text-xs">{{ detail.traceId || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item v-if="detail.errorMessage" :span="2" label="失败摘要">
              <span class="text-[var(--solid-danger)]">{{ detail.errorMessage }}</span>
            </el-descriptions-item>
          </el-descriptions>

          <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
            <div class="mb-1.5 flex items-center justify-between gap-2">
              <span class="text-xs font-medium text-ink-secondary">原始出站事件信封载荷 (JSON)</span>
              <el-button
                size="small"
                plain
                :icon="CopyDocument"
                @click="copyPlainText(detail.payloadJson || '', '已复制原始出站载荷')"
              >
                复制载荷
              </el-button>
            </div>
            <pre
              data-testid="open-webhook-log-detail-payload"
              class="m-0 max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono-data text-xs leading-relaxed text-ink"
            >{{ formatJsonPretty(detail.payloadJson) || '--' }}</pre>
          </div>

          <div class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3">
            <div class="mb-1.5 text-xs font-medium text-ink-secondary">远端响应体片段（不超过 4KB）</div>
            <pre
              v-if="detail.responseSnippet"
              data-testid="open-webhook-log-detail-response"
              class="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono-data text-xs leading-relaxed text-ink"
            >{{ detail.responseSnippet }}</pre>
            <span v-else class="text-xs text-ink-secondary">无响应体文本</span>
          </div>
        </div>
      </div>

      <template #footer="{ cancel }">
        <el-button @click="cancel">关闭</el-button>
        <el-button
          v-if="detail && canReplayWebhookLog(detail)"
          v-permission="OPEN_PLATFORM_PERMS.LOG"
          type="warning"
          :icon="RefreshRight"
          @click="handleReplayLog(detail)"
        >
          重放投递
        </el-button>
      </template>
    </AtengDrawer>
  </div>
</template>

<style scoped>
.ext-open-platform-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
