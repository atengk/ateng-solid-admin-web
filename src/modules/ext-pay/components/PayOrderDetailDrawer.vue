<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElMessage,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  closePayOrder,
  getPayOrderDetail,
  syncPayOrder,
  syncPayRefund,
  type PayOrderDetailVO,
  type PayRefundItemVO,
} from '../api/pay';
import {
  PAY_PERMS,
  computeRemainingRefundableCents,
  formatMoney,
  resolveOrderRefundStatusMeta,
  resolveOrderStatusMeta,
  resolvePayChannelMeta,
  resolveRefundStatusMeta,
  resolveTradeSceneLabel,
} from '../payHelper';
import PayRefundCreateDialog from './PayRefundCreateDialog.vue';

/**
 * 支付订单详情只读与运维抽屉（740px）：
 * 展示交易金额汇总、业务单据、渠道流水号、关联退款单明细，
 * 并集成主动查单同步、手动关单、原路退款与在途退款查退操作。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayOrderDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标支付订单主键。 */
  orderId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'changed'): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const detail = ref<PayOrderDetailVO | null>(null);
const actionLoading = ref<boolean>(false);
const syncingRefundId = ref<string>('');
const refundDialogVisible = ref<boolean>(false);

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  runDetailLoad,
} = useDetailDialogState();

const canOperateOrder = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.ORDER_OPERATE));
const canCreateRefund = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.REFUND_CREATE));

const remainingRefundCents = computed<number>(() => {
  if (!detail.value) {
    return 0;
  }
  return computeRemainingRefundableCents(detail.value.paidAmount, detail.value.refundedAmount);
});

const canRefundOrder = computed<boolean>(
  () =>
    canCreateRefund.value &&
    detail.value?.status === 'SUCCESS' &&
    detail.value.refundStatus !== 'FULL' &&
    remainingRefundCents.value > 0,
);

function asRefundRow(row: unknown): PayRefundItemVO {
  return row as PayRefundItemVO;
}

async function loadOrderDetail(): Promise<void> {
  const targetId = props.orderId?.trim();
  if (!targetId) {
    detail.value = null;
    return;
  }
  await runDetailLoad({
    loader: () => getPayOrderDetail(targetId),
    onLoaded: data => {
      detail.value = data;
    },
    errorFallback: '加载支付订单详情失败，请关闭重试',
  });
}

function handleClosed(): void {
  resetDialogState();
  detail.value = null;
  actionLoading.value = false;
  syncingRefundId.value = '';
  refundDialogVisible.value = false;
}

async function handleSyncOrder(): Promise<void> {
  if (!detail.value || actionLoading.value) {
    return;
  }
  actionLoading.value = true;
  try {
    detail.value = await syncPayOrder(detail.value.id);
    ElMessage.success('已同步渠道最新订单状态');
    emit('changed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '主动查单同步失败，请稍后重试'));
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleCloseOrder(): Promise<void> {
  if (!detail.value || actionLoading.value) {
    return;
  }
  const current = detail.value;
  await runConfirmedAction({
    title: '关闭支付订单确认',
    message: `确认关闭待支付订单【${current.payOrderNo}】吗？关闭前系统会先向渠道核实未支付。`,
    confirmButtonText: '确认关单',
    successMessage: `已关闭订单【${current.payOrderNo}】`,
    errorFallback: '关单失败，请稍后刷新状态',
    execute: async () => {
      detail.value = await closePayOrder(current.id, '管理员手动关单');
    },
    onSuccess: () => {
      emit('changed');
    },
  });
}

async function handleSyncRefund(row: PayRefundItemVO): Promise<void> {
  if (syncingRefundId.value) {
    return;
  }
  syncingRefundId.value = row.id;
  try {
    await syncPayRefund(row.id);
    ElMessage.success(`已同步退款单【${row.refundNo}】状态`);
    await loadOrderDetail();
    emit('changed');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '同步退款状态失败'));
    }
  } finally {
    syncingRefundId.value = '';
  }
}

async function handleRefunded(): Promise<void> {
  await loadOrderDetail();
  emit('changed');
}

watch(
  () => [props.modelValue, props.orderId] as const,
  ([opened]) => {
    if (opened) {
      void loadOrderDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="支付订单详情"
    size="740px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="pay-order-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="8" animated />

      <template v-else-if="detail">
        <div
          class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono-data text-sm font-semibold text-ink">
                {{ detail.payOrderNo }}
              </span>
              <el-tag v-if="detail.sandboxTest" size="small" type="warning" effect="plain">
                沙箱
              </el-tag>
              <el-tag
                size="small"
                :type="resolveOrderStatusMeta(detail.status).tagType"
                :effect="resolveOrderStatusMeta(detail.status).effect"
              >
                {{ resolveOrderStatusMeta(detail.status).label }}
              </el-tag>
              <el-tag
                size="small"
                :type="resolveOrderRefundStatusMeta(detail.refundStatus).tagType"
                :effect="resolveOrderRefundStatusMeta(detail.refundStatus).effect"
              >
                {{ resolveOrderRefundStatusMeta(detail.refundStatus).label }}
              </el-tag>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <el-button
                v-if="canOperateOrder"
                native-type="button"
                size="small"
                plain
                :loading="actionLoading"
                @click="handleSyncOrder"
              >
                主动查单
              </el-button>
              <el-button
                v-if="canOperateOrder && detail.status === 'WAITING'"
                native-type="button"
                size="small"
                type="warning"
                plain
                :disabled="actionLoading"
                @click="handleCloseOrder"
              >
                关闭订单
              </el-button>
              <el-button
                v-if="canRefundOrder"
                native-type="button"
                size="small"
                type="danger"
                @click="refundDialogVisible = true"
              >
                发起退款
              </el-button>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="flex flex-col gap-0.5">
              <span class="text-xs text-ink-muted">应付金额</span>
              <span class="tabular-nums text-sm font-semibold text-ink">
                {{ formatMoney(detail.totalAmount) }}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-xs text-ink-muted">实付金额</span>
              <span class="tabular-nums text-sm font-semibold text-[var(--solid-success)]">
                {{ formatMoney(detail.paidAmount) }}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-xs text-ink-muted">已退金额</span>
              <span class="tabular-nums text-sm font-semibold text-ink">
                {{ formatMoney(detail.refundedAmount) }}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-xs text-ink-muted">可退余额</span>
              <span class="tabular-nums text-sm font-semibold text-primary">
                {{ formatMoney(detail.refundableAmount) }}
              </span>
            </div>
          </div>
        </div>

        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="支付渠道">
            {{ resolvePayChannelMeta(detail.channelType).label }}
          </el-descriptions-item>
          <el-descriptions-item label="商户编码">
            <span class="font-mono-data">{{ detail.merchantCode }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="交易场景">
            {{ resolveTradeSceneLabel(detail.tradeScene) }}
          </el-descriptions-item>
          <el-descriptions-item label="业务类型">
            <span class="font-mono-data">{{ detail.bizType }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="业务单号">
            <span class="font-mono-data">{{ detail.bizOrderNo }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="订单标题">
            {{ detail.subject }}
          </el-descriptions-item>
          <el-descriptions-item label="渠道流水号" :span="2">
            <span class="font-mono-data">{{ detail.channelTradeNo || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="买家脱敏标识">
            <span class="font-mono-data">{{ detail.payerIdentity || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="幂等键">
            <span class="font-mono-data">{{ detail.idempotencyKey || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">
            <span class="tabular-nums">{{ detail.createTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="支付时间">
            <span class="tabular-nums">{{ detail.payTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="过期时间">
            <span class="tabular-nums">{{ detail.expireTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="关单时间">
            <span class="tabular-nums">{{ detail.closeTime || '--' }}</span>
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.closeReason" label="关单原因" :span="2">
            {{ detail.closeReason }}
          </el-descriptions-item>
          <el-descriptions-item label="异步回调快照" :span="2">
            <span class="font-mono-data break-all text-xs">{{ detail.notifyUrl || '--' }}</span>
          </el-descriptions-item>
        </el-descriptions>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">
            关联退款记录（<span class="tabular-nums">{{ detail.refunds.length }}</span>）
          </h3>
          <el-table :data="detail.refunds" size="small" border empty-text="暂无关联退款记录">
            <el-table-column prop="refundNo" label="退款单号" min-width="160" show-overflow-tooltip>
              <template #default="{ row }">
                <span class="font-mono-data text-xs">{{ asRefundRow(row).refundNo }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="refundAmount" label="金额" width="96" align="right">
              <template #default="{ row }">
                <span class="tabular-nums">{{ formatMoney(asRefundRow(row).refundAmount) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="status" label="状态" width="92" align="center">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="resolveRefundStatusMeta(asRefundRow(row).status).tagType"
                  :effect="resolveRefundStatusMeta(asRefundRow(row).status).effect"
                >
                  {{ resolveRefundStatusMeta(asRefundRow(row).status).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="reason" label="原因 / 失败摘要" min-width="132" show-overflow-tooltip>
              <template #default="{ row }">
                {{ asRefundRow(row).failReason || asRefundRow(row).reason || '--' }}
              </template>
            </el-table-column>
            <el-table-column prop="refundTime" label="时间" width="142">
              <template #default="{ row }">
                <span class="tabular-nums text-xs text-ink-secondary">
                  {{ asRefundRow(row).refundTime || asRefundRow(row).createTime || '--' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="84" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="asRefundRow(row).status === 'PENDING'"
                  native-type="button"
                  type="primary"
                  link
                  size="small"
                  :loading="syncingRefundId === asRefundRow(row).id"
                  @click="handleSyncRefund(asRefundRow(row))"
                >
                  查退
                </el-button>
                <span v-else class="text-xs text-ink-muted">--</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </template>
    </div>

    <PayRefundCreateDialog
      v-if="detail"
      v-model="refundDialogVisible"
      :pay-order-no="detail.payOrderNo"
      :paid-amount="detail.paidAmount"
      :refunded-amount="detail.refundedAmount"
      :refundable-amount="detail.refundableAmount"
      @refunded="handleRefunded"
    />
  </AtengDrawer>
</template>

<style scoped></style>
