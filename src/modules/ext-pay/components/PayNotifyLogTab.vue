<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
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
import {
  AtengDrawer,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  getPayNotifyLogDetail,
  getPayNotifyLogPage,
  replayPayNotifyLog,
  type PayMerchantOptionVO,
  type PayNotifyLogDetailVO,
  type PayNotifyLogPageItemVO,
  type PayNotifyLogPageQuery,
} from '../api/pay';
import {
  NOTIFY_PROCESS_STATUS_OPTIONS,
  NOTIFY_VERIFY_STATUS_OPTIONS,
  PAY_CHANNEL_OPTIONS,
  PAY_PERMS,
  canReplayNotifyLog,
  formatDurationMs,
  formatPrettyJson,
  resolveNotifyEventLabel,
  resolvePayChannelMeta,
  resolveProcessStatusMeta,
  resolveVerifyStatusMeta,
} from '../payHelper';

/**
 * 异步回调通知日志只读页签（Tab 4）：
 * 展示入站验签状态、处理状态、HTTP 应答码、白名单请求头与截断原始报文快照，
 * 严格仅对 VERIFIED + FAILED 记录向具备 ext:pay:notify:replay 权限的账号开放「幂等重放」按钮。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayNotifyLogTab' });

defineProps<{
  /** 当前租户启用态商户下拉选项。 */
  merchantOptions: readonly PayMerchantOptionVO[];
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

interface NotifyTableQuery extends PayNotifyLogPageQuery {
  createTimeRange?: [string, string];
}

const STORAGE_KEY = 'ext:table:ext-pay-notify-logs';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'refundNo', 'channelTradeNo', 'clientIp'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<PayNotifyLogPageItemVO>>();
const detailDrawerVisible = ref<boolean>(false);
const activeDetail = ref<PayNotifyLogDetailVO | null>(null);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

const canReplay = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.NOTIFY_REPLAY));

const pagination = usePagination<PayNotifyLogPageItemVO, NotifyTableQuery>(
  rawParams => {
    const { createTimeRange, ...rest } = rawParams;
    const query: PayNotifyLogPageQuery = {
      ...rest,
      createTimeStart: createTimeRange?.[0] || undefined,
      createTimeEnd: createTimeRange?.[1] || undefined,
    };
    return getPayNotifyLogPage(query);
  },
  {
    defaultSize: 10,
    defaultParams: {
      payOrderNo: undefined,
      merchantId: undefined,
      channelType: undefined,
      verifyStatus: undefined,
      processStatus: undefined,
      createTimeRange: undefined,
    },
  },
);

function asNotifyRow(row: unknown): PayNotifyLogPageItemVO {
  return row as PayNotifyLogPageItemVO;
}

async function openDetailDrawer(row: PayNotifyLogPageItemVO): Promise<void> {
  activeDetail.value = null;
  detailDrawerVisible.value = true;
  await runDetailLoad({
    loader: () => getPayNotifyLogDetail(row.id),
    onLoaded: data => {
      activeDetail.value = data;
    },
    errorFallback: '加载异步通知日志详情失败',
  });
}

function handleDetailClosed(): void {
  resetDialogState();
  activeDetail.value = null;
}

async function handleReplay(row: PayNotifyLogPageItemVO): Promise<void> {
  if (!canReplay.value || !canReplayNotifyLog(row)) {
    return;
  }
  await runConfirmedAction({
    title: '幂等重放异步回调确认',
    message: `确认基于已验签的原始报文重新推进通知记录 #${row.id} 吗？系统将使用幂等锁防止重复入账。`,
    confirmButtonText: '确认重放',
    successMessage: '已完成异步回调幂等重放',
    errorFallback: '重放异步回调失败，请查看详情日志',
    execute: async () => {
      const updated = await replayPayNotifyLog(row.id);
      if (activeDetail.value?.id === row.id) {
        activeDetail.value = updated;
      }
      ElMessage.info(`重放后状态：${resolveProcessStatusMeta(updated.processStatus).label}`);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function refresh(): Promise<void> {
  await pagination.refresh();
}

defineExpose({ refresh });
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="pay-notify-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无异步回调通知日志"
      search-empty-description="未检索到匹配的回调通知记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="支付单号" prop="payOrderNo">
            <el-input
              v-model="pagination.query.payOrderNo"
              clearable
              class="font-mono-data"
              placeholder="请输入平台支付单号"
            />
          </el-form-item>

          <el-form-item label="支付商户" prop="merchantId">
            <el-select v-model="pagination.query.merchantId" clearable placeholder="全部商户">
              <el-option
                v-for="item in merchantOptions"
                :key="item.id"
                :label="`${item.merchantName} (${item.merchantCode})`"
                :value="item.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="支付渠道" prop="channelType">
            <el-select v-model="pagination.query.channelType" clearable placeholder="全部渠道">
              <el-option
                v-for="item in PAY_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="验签状态" prop="verifyStatus">
            <el-select v-model="pagination.query.verifyStatus" clearable placeholder="全部验签态">
              <el-option
                v-for="item in NOTIFY_VERIFY_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="处理状态" prop="processStatus">
            <el-select v-model="pagination.query.processStatus" clearable placeholder="全部处理态">
              <el-option
                v-for="item in NOTIFY_PROCESS_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="接收时间" prop="createTimeRange">
            <el-date-picker
              v-model="pagination.query.createTimeRange"
              type="datetimerange"
              value-format="YYYY-MM-DD HH:mm:ss"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              class="w-full"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="日志 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asNotifyRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="payOrderNo" label="支付单号" min-width="172" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">
            {{ asNotifyRow(row).payOrderNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="refundNo" label="退款单号" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asNotifyRow(row).refundNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="merchantCode" label="商户 / 渠道" min-width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col gap-0.5 leading-tight">
            <span class="font-mono-data text-xs text-ink">
              {{ asNotifyRow(row).merchantCode || '未知令牌' }}
            </span>
            <el-tag
              size="small"
              :type="resolvePayChannelMeta(asNotifyRow(row).channelType).tagType"
              :effect="resolvePayChannelMeta(asNotifyRow(row).channelType).effect"
              class="w-fit"
            >
              {{ resolvePayChannelMeta(asNotifyRow(row).channelType).label }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="notifyEventType" label="事件类型" width="96" align="center">
        <template #default="{ row }">
          <span class="text-xs text-ink-regular">
            {{ resolveNotifyEventLabel(asNotifyRow(row).notifyEventType) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="verifyStatus"
        label="验签状态"
        width="102"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveVerifyStatusMeta(asNotifyRow(row).verifyStatus).tagType"
            :effect="resolveVerifyStatusMeta(asNotifyRow(row).verifyStatus).effect"
          >
            {{ resolveVerifyStatusMeta(asNotifyRow(row).verifyStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="processStatus"
        label="处理状态"
        width="102"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveProcessStatusMeta(asNotifyRow(row).processStatus).tagType"
            :effect="resolveProcessStatusMeta(asNotifyRow(row).processStatus).effect"
          >
            {{ resolveProcessStatusMeta(asNotifyRow(row).processStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="httpStatus" label="HTTP / 耗时" width="112" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asNotifyRow(row).httpStatus }} · {{ formatDurationMs(asNotifyRow(row).durationMs) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="replayCount" label="重放次" width="82" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asNotifyRow(row).replayCount }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="channelTradeNo" label="渠道流水号" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asNotifyRow(row).channelTradeNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="clientIp" label="来源 IP" width="124" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asNotifyRow(row).clientIp || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="接收时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asNotifyRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="148" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-pay-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asNotifyRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canReplay && canReplayNotifyLog(asNotifyRow(row))"
              :data-testid="`pay-notify-replay-btn-${asNotifyRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="handleReplay(asNotifyRow(row))"
            >
              幂等重放
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AtengDrawer
      v-model="detailDrawerVisible"
      title="异步回调通知详情"
      size="720px"
      :show-footer="false"
      @closed="handleDetailClosed"
    >
      <div data-testid="pay-notify-detail-drawer" class="flex flex-col gap-4">
        <FormErrorBanner :message="submitError" />

        <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

        <template v-else-if="activeDetail">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <el-tag
                size="small"
                :type="resolveVerifyStatusMeta(activeDetail.verifyStatus).tagType"
                :effect="resolveVerifyStatusMeta(activeDetail.verifyStatus).effect"
              >
                {{ resolveVerifyStatusMeta(activeDetail.verifyStatus).label }}
              </el-tag>
              <el-tag
                size="small"
                :type="resolveProcessStatusMeta(activeDetail.processStatus).tagType"
                :effect="resolveProcessStatusMeta(activeDetail.processStatus).effect"
              >
                {{ resolveProcessStatusMeta(activeDetail.processStatus).label }}
              </el-tag>
              <span class="tabular-nums text-xs text-ink-secondary">
                HTTP {{ activeDetail.httpStatus }} · {{ formatDurationMs(activeDetail.durationMs) }}
              </span>
            </div>

            <el-button
              v-if="canReplay && canReplayNotifyLog(activeDetail)"
              native-type="button"
              size="small"
              type="warning"
              @click="handleReplay(activeDetail)"
            >
              幂等重放
            </el-button>
          </div>

          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="日志 ID">
              <span class="font-mono-data">{{ activeDetail.id }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="回调令牌(脱敏)">
              <span class="font-mono-data">{{ activeDetail.notifyTokenMasked || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="商户编码">
              <span class="font-mono-data">{{ activeDetail.merchantCode || '未知' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="事件类型">
              {{ resolveNotifyEventLabel(activeDetail.notifyEventType) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付单号">
              <span class="font-mono-data">{{ activeDetail.payOrderNo || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="退款单号">
              <span class="font-mono-data">{{ activeDetail.refundNo || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="来源 IP">
              <span class="tabular-nums">{{ activeDetail.clientIp || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="已重放次数">
              <span class="tabular-nums">{{ activeDetail.replayCount }}</span>
            </el-descriptions-item>
            <el-descriptions-item v-if="activeDetail.errorMessage" label="错误摘要" :span="2">
              <span class="text-xs text-[var(--solid-danger)]">{{ activeDetail.errorMessage }}</span>
            </el-descriptions-item>
          </el-descriptions>

          <section class="flex flex-col gap-1.5">
            <h3 class="m-0 text-xs font-semibold text-ink">白名单请求头（Headers）</h3>
            <pre
              class="font-mono-data m-0 max-h-48 overflow-auto rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs whitespace-pre-wrap break-all text-ink-regular"
            >{{ formatPrettyJson(activeDetail.headersJson) || '{}' }}</pre>
          </section>

          <section class="flex flex-col gap-1.5">
            <h3 class="m-0 text-xs font-semibold text-ink">截断原始请求体（Request Body）</h3>
            <pre
              class="font-mono-data m-0 max-h-60 overflow-auto rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs whitespace-pre-wrap break-all text-ink-regular"
            >{{ formatPrettyJson(activeDetail.requestBody) || '--' }}</pre>
          </section>

          <section class="flex flex-col gap-1.5">
            <h3 class="m-0 text-xs font-semibold text-ink">渠道应答报文（Response Body）</h3>
            <pre
              class="font-mono-data m-0 max-h-36 overflow-auto rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs whitespace-pre-wrap break-all text-ink-regular"
            >{{ activeDetail.responseBody || '--' }}</pre>
          </section>
        </template>
      </div>
    </AtengDrawer>
  </div>
</template>

<style scoped>
.ext-pay-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
