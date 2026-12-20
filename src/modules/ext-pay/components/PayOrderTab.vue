<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  closePayOrder,
  getPayOrderPage,
  syncPayOrder,
  type PayMerchantOptionVO,
  type PayOrderPageItemVO,
  type PayOrderPageQuery,
} from '../api/pay';
import {
  PAY_CHANNEL_OPTIONS,
  PAY_ORDER_REFUND_STATUS_OPTIONS,
  PAY_ORDER_STATUS_OPTIONS,
  PAY_PERMS,
  formatMoney,
  resolveOrderRefundStatusMeta,
  resolveOrderStatusMeta,
  resolvePayChannelMeta,
  resolveTradeSceneLabel,
} from '../payHelper';
import PayRefundCreateDialog from './PayRefundCreateDialog.vue';

/**
 * 支付订单台账页签（Tab 2）：
 * 提供多维检索（单号、业务单号、渠道、商户、主状态、退款态、时间区间），
 * 沙箱试单徽标、等宽数值金额列、主动查单同步、关单及快捷发起原路退款。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayOrderTab' });

defineProps<{
  /** 当前租户启用态商户下拉选项。 */
  merchantOptions: readonly PayMerchantOptionVO[];
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'view-order', orderId: string): void;
  (e: 'refunded'): void;
}>();

interface OrderTableQuery extends PayOrderPageQuery {
  createTimeRange?: [string, string];
}

const STORAGE_KEY = 'ext:table:ext-pay-orders';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'channelTradeNo', 'tradeScene', 'payTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<PayOrderPageItemVO>>();
const syncingId = ref<string>('');
const refundDialogVisible = ref<boolean>(false);
const refundTarget = reactive({
  payOrderNo: '',
  paidAmount: '0.00',
  refundedAmount: '0.00',
});

const canOperateOrder = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.ORDER_OPERATE));
const canCreateRefund = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.REFUND_CREATE));

const pagination = usePagination<PayOrderPageItemVO, OrderTableQuery>(
  rawParams => {
    const { createTimeRange, ...rest } = rawParams;
    const query: PayOrderPageQuery = {
      ...rest,
      createTimeStart: createTimeRange?.[0] || undefined,
      createTimeEnd: createTimeRange?.[1] || undefined,
    };
    return getPayOrderPage(query);
  },
  {
    defaultSize: 10,
    defaultParams: {
      payOrderNo: undefined,
      bizOrderNo: undefined,
      channelType: undefined,
      merchantId: undefined,
      status: undefined,
      refundStatus: undefined,
      createTimeRange: undefined,
    },
  },
);

function asOrderRow(row: unknown): PayOrderPageItemVO {
  return row as PayOrderPageItemVO;
}

async function handleSyncOrder(row: PayOrderPageItemVO): Promise<void> {
  if (syncingId.value) {
    return;
  }
  syncingId.value = row.id;
  try {
    await syncPayOrder(row.id);
    ElMessage.success(`已同步订单【${row.payOrderNo}】状态`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '主动查单同步失败，请稍后重试'));
    }
  } finally {
    syncingId.value = '';
  }
}

async function handleCloseOrder(row: PayOrderPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '关闭支付订单确认',
    message: `确认关闭待支付订单【${row.payOrderNo}】吗？关单前服务端将先向渠道核实未支付。`,
    confirmButtonText: '确认关单',
    successMessage: `已关闭订单【${row.payOrderNo}】`,
    errorFallback: '关闭支付订单失败，请刷新状态后重试',
    execute: async () => {
      await closePayOrder(row.id, '管理员手动关单');
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

function openRefundDialog(row: PayOrderPageItemVO): void {
  refundTarget.payOrderNo = row.payOrderNo;
  refundTarget.paidAmount = row.paidAmount;
  refundTarget.refundedAmount = row.refundedAmount;
  refundDialogVisible.value = true;
}

async function handleRefunded(): Promise<void> {
  await pagination.refresh();
  emit('refunded');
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
      data-testid="pay-order-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无支付订单记录"
      search-empty-description="未检索到匹配的支付订单"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="平台单号" prop="payOrderNo">
            <el-input
              v-model="pagination.query.payOrderNo"
              clearable
              class="font-mono-data"
              placeholder="请输入支付单号"
            />
          </el-form-item>

          <el-form-item label="业务单号" prop="bizOrderNo">
            <el-input
              v-model="pagination.query.bizOrderNo"
              clearable
              class="font-mono-data"
              placeholder="请输入上游业务单号"
            />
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

          <el-form-item label="订单状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in PAY_ORDER_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="退款状态" prop="refundStatus">
            <el-select v-model="pagination.query.refundStatus" clearable placeholder="全部退款态">
              <el-option
                v-for="item in PAY_ORDER_REFUND_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="创建时间" prop="createTimeRange">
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

      <el-table-column prop="id" label="订单 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asOrderRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="payOrderNo" label="平台支付单号" min-width="170" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="font-mono-data truncate text-xs font-medium text-ink">
              {{ asOrderRow(row).payOrderNo }}
            </span>
            <el-tag
              v-if="asOrderRow(row).sandboxTest"
              size="small"
              type="warning"
              effect="plain"
              class="shrink-0"
            >
              沙箱
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="bizOrderNo" label="业务单据" min-width="148" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col leading-tight">
            <span class="font-mono-data text-xs text-ink">{{ asOrderRow(row).bizOrderNo }}</span>
            <span class="font-mono-data text-[11px] text-ink-muted">
              {{ asOrderRow(row).bizType }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="merchantCode" label="商户 / 渠道" min-width="158" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col gap-0.5 leading-tight">
            <span class="font-mono-data text-xs text-ink">{{ asOrderRow(row).merchantCode }}</span>
            <el-tag
              size="small"
              :type="resolvePayChannelMeta(asOrderRow(row).channelType).tagType"
              :effect="resolvePayChannelMeta(asOrderRow(row).channelType).effect"
              class="w-fit"
            >
              {{ resolvePayChannelMeta(asOrderRow(row).channelType).label }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="tradeScene" label="交易场景" width="108" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveTradeSceneLabel(asOrderRow(row).tradeScene) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="totalAmount" label="应付 / 实付 / 已退" width="148" align="right">
        <template #default="{ row }">
          <div class="tabular-nums flex flex-col leading-tight text-xs">
            <span class="font-medium text-ink">{{ formatMoney(asOrderRow(row).totalAmount) }}</span>
            <span class="text-[11px] text-ink-muted">
              实 {{ formatMoney(asOrderRow(row).paidAmount, '') }} / 退
              {{ formatMoney(asOrderRow(row).refundedAmount, '') }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="主状态"
        width="88"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveOrderStatusMeta(asOrderRow(row).status).tagType"
            :effect="resolveOrderStatusMeta(asOrderRow(row).status).effect"
          >
            {{ resolveOrderStatusMeta(asOrderRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="refundStatus"
        label="退款态"
        width="92"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveOrderRefundStatusMeta(asOrderRow(row).refundStatus).tagType"
            :effect="resolveOrderRefundStatusMeta(asOrderRow(row).refundStatus).effect"
          >
            {{ resolveOrderRefundStatusMeta(asOrderRow(row).refundStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="channelTradeNo" label="渠道流水号" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asOrderRow(row).channelTradeNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="payTime" label="支付时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asOrderRow(row).payTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="144">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asOrderRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="196" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-pay-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              @click="emit('view-order', asOrderRow(row).id)"
            >
              详情
            </el-button>
            <el-button
              v-if="canOperateOrder"
              :data-testid="`pay-order-sync-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :loading="syncingId === asOrderRow(row).id"
              @click="handleSyncOrder(asOrderRow(row))"
            >
              查单
            </el-button>
            <el-button
              v-if="canOperateOrder && asOrderRow(row).status === 'WAITING'"
              :data-testid="`pay-order-close-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="handleCloseOrder(asOrderRow(row))"
            >
              关单
            </el-button>
            <el-button
              v-if="
                canCreateRefund &&
                asOrderRow(row).status === 'SUCCESS' &&
                asOrderRow(row).refundStatus !== 'FULL'
              "
              :data-testid="`pay-order-refund-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="openRefundDialog(asOrderRow(row))"
            >
              退款
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <PayRefundCreateDialog
      v-model="refundDialogVisible"
      :pay-order-no="refundTarget.payOrderNo"
      :paid-amount="refundTarget.paidAmount"
      :refunded-amount="refundTarget.refundedAmount"
      @refunded="handleRefunded"
    />
  </div>
</template>

<style scoped>
.ext-pay-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
