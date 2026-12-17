<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
} from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengQRCode } from '@atengk/barcode-vue/qrcode';
import '@atengk/barcode-vue/style.css';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createPaySandboxOrder,
  getPayOrderPage,
  triggerPaySandboxMockNotify,
  type PayMerchantOptionVO,
  type PayOrderRefundStatus,
  type PayOrderStatus,
  type PaySandboxMockEventType,
  type PaySandboxOrderVO,
  type PayTradeScene,
} from '../api/pay';
import {
  PAY_TRADE_SCENE_OPTIONS,
  SANDBOX_POLL_INTERVAL_MS,
  computeRemainingRefundableCents,
  copyTextToClipboard,
  formatCentsToYuan,
  formatMoney,
  resolveOrderRefundStatusMeta,
  resolveOrderStatusMeta,
  resolvePayChannelMeta,
  validateSandboxAmount,
} from '../payHelper';

/**
 * 沙箱收银测试弹窗（复用 @atengk/barcode-vue/qrcode 子路径渲染付款二维码）：
 * 实时校验真实微信/支付宝通道单笔上限 1.00 元，发起试单后启动 2s 短轮询自动跟踪终态，
 * 仅对 MOCK 商户订单暴露「模拟支付成功」「模拟超时关单」「模拟部分退款」后端代签回调闭环按钮，
 * 关闭弹窗与组件卸载时立即销毁定时器。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PaySandboxDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 当前租户启用态商户下拉选项。 */
  merchantOptions: readonly PayMerchantOptionVO[];
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'activity'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const form = reactive<{
  merchantId: string;
  tradeScene: PayTradeScene;
  amount: string;
  subject: string;
}>({
  merchantId: '',
  tradeScene: 'NATIVE',
  amount: '0.01',
  subject: '支付中心沙箱试单',
});

const creating = ref<boolean>(false);
const mockBusyEvent = ref<PaySandboxMockEventType | ''>('');
const submitError = ref<string>('');
const sandboxOrder = ref<PaySandboxOrderVO | null>(null);
const liveOrderStatus = ref<PayOrderStatus>('WAITING');
const liveRefundStatus = ref<PayOrderRefundStatus>('NONE');
const livePaidAmount = ref<string>('0.00');
const liveRefundedAmount = ref<string>('0.00');
const pollingActive = ref<boolean>(false);
const lastMockFeedback = ref<string>('');

let pollTimer: ReturnType<typeof setInterval> | undefined;
let pollGeneration = 0;

const selectedMerchant = computed<PayMerchantOptionVO | undefined>(() =>
  props.merchantOptions.find(item => item.id === form.merchantId),
);

const amountValidationError = computed<string>(() => {
  if (!form.merchantId) {
    return '';
  }
  return validateSandboxAmount(selectedMerchant.value?.channelType, form.amount);
});

const qrCodeValue = computed<string>(() => {
  const order = sandboxOrder.value;
  if (!order) {
    return '';
  }
  return (order.qrCode || order.payUrl || '').trim();
});

const isMockSandboxOrder = computed<boolean>(
  () =>
    Boolean(sandboxOrder.value) &&
    sandboxOrder.value?.channelType === 'MOCK' &&
    selectedMerchant.value?.channelType === 'MOCK',
);

const remainingRefundCents = computed<number>(() =>
  computeRemainingRefundableCents(livePaidAmount.value, liveRefundedAmount.value),
);

const canMockPay = computed<boolean>(
  () => isMockSandboxOrder.value && liveOrderStatus.value === 'WAITING' && !mockBusyEvent.value,
);

const canMockClose = computed<boolean>(
  () => isMockSandboxOrder.value && liveOrderStatus.value === 'WAITING' && !mockBusyEvent.value,
);

const canMockRefund = computed<boolean>(
  () =>
    isMockSandboxOrder.value &&
    liveOrderStatus.value === 'SUCCESS' &&
    liveRefundStatus.value !== 'FULL' &&
    remainingRefundCents.value > 0 &&
    !mockBusyEvent.value,
);

function stopPolling(): void {
  pollGeneration += 1;
  pollingActive.value = false;
  if (pollTimer !== undefined) {
    clearInterval(pollTimer);
    pollTimer = undefined;
  }
}

async function pollOrderStatus(): Promise<void> {
  const order = sandboxOrder.value;
  if (!order || !visible.value) {
    stopPolling();
    return;
  }
  const currentGen = pollGeneration;
  try {
    const page = await getPayOrderPage({
      payOrderNo: order.payOrderNo,
      current: 1,
      size: 1,
    });
    if (currentGen !== pollGeneration || !visible.value) {
      return;
    }
    const latest = page.records.find(item => item.payOrderNo === order.payOrderNo);
    if (!latest) {
      return;
    }
    liveOrderStatus.value = latest.status;
    liveRefundStatus.value = latest.refundStatus;
    livePaidAmount.value = latest.paidAmount;
    liveRefundedAmount.value = latest.refundedAmount;
    if (latest.status !== 'WAITING') {
      stopPolling();
      emit('activity');
    }
  } catch {
    // 轮询瞬态失败静默忽略，等待下一周期重试
  }
}

function startPolling(): void {
  stopPolling();
  if (!sandboxOrder.value || liveOrderStatus.value !== 'WAITING' || !visible.value) {
    return;
  }
  pollingActive.value = true;
  pollTimer = setInterval(() => {
    void pollOrderStatus();
  }, SANDBOX_POLL_INTERVAL_MS);
}

function ensureDefaultMerchant(): void {
  if (!form.merchantId || !props.merchantOptions.some(item => item.id === form.merchantId)) {
    form.merchantId = props.merchantOptions[0]?.id ?? '';
  }
}

function resetSandboxState(): void {
  stopPolling();
  submitError.value = '';
  sandboxOrder.value = null;
  liveOrderStatus.value = 'WAITING';
  liveRefundStatus.value = 'NONE';
  livePaidAmount.value = '0.00';
  liveRefundedAmount.value = '0.00';
  lastMockFeedback.value = '';
  mockBusyEvent.value = '';
}

function handleDialogClosed(): void {
  resetSandboxState();
}

function handleMerchantChange(): void {
  if (sandboxOrder.value) {
    resetSandboxState();
  }
}

async function handleCopyPayLink(): Promise<void> {
  if (!qrCodeValue.value) {
    return;
  }
  const ok = await copyTextToClipboard(qrCodeValue.value);
  if (ok) {
    ElMessage.success('已复制付款二维码内容');
  } else {
    ElMessage.warning('剪贴板不可用，请手动复制');
  }
}

async function handleCreateOrder(): Promise<void> {
  if (creating.value) {
    return;
  }
  submitError.value = '';
  lastMockFeedback.value = '';

  if (!form.merchantId) {
    submitError.value = '请先选择一个启用态支付商户';
    return;
  }
  const amountError = validateSandboxAmount(selectedMerchant.value?.channelType, form.amount);
  if (amountError) {
    submitError.value = amountError;
    return;
  }

  stopPolling();
  creating.value = true;
  try {
    const created = await createPaySandboxOrder({
      merchantId: form.merchantId,
      tradeScene: form.tradeScene,
      amount: form.amount.trim(),
      subject: form.subject.trim() || '支付中心沙箱试单',
    });
    sandboxOrder.value = created;
    liveOrderStatus.value = created.status;
    liveRefundStatus.value = 'NONE';
    livePaidAmount.value = '0.00';
    liveRefundedAmount.value = '0.00';
    emit('activity');
    if (created.status === 'WAITING') {
      startPolling();
    }
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      submitError.value = resolveContextualErrorMessage(error, '发起沙箱试单失败，请核对商户配置');
    } else {
      submitError.value = resolveContextualErrorMessage(error, '发起沙箱试单未通过');
    }
  } finally {
    creating.value = false;
  }
}

function computePartialRefundYuan(): string {
  const remaining = remainingRefundCents.value;
  if (remaining <= 1) {
    return formatCentsToYuan(remaining);
  }
  return formatCentsToYuan(Math.max(1, Math.floor(remaining / 2)));
}

async function handleTriggerMock(eventType: PaySandboxMockEventType): Promise<void> {
  const order = sandboxOrder.value;
  if (!order || !isMockSandboxOrder.value || mockBusyEvent.value) {
    return;
  }
  submitError.value = '';
  lastMockFeedback.value = '';
  mockBusyEvent.value = eventType;

  try {
    const refundAmount = eventType === 'REFUND' ? computePartialRefundYuan() : undefined;
    const res = await triggerPaySandboxMockNotify({
      payOrderNo: order.payOrderNo,
      eventType,
      refundAmount,
      reason:
        eventType === 'ORDER_CLOSED'
          ? '沙箱模拟超时关单'
          : eventType === 'REFUND'
            ? '沙箱模拟部分退款'
            : undefined,
    });
    liveOrderStatus.value = res.orderStatus;
    liveRefundStatus.value = res.orderRefundStatus;
    if (eventType === 'PAYMENT' && res.orderStatus === 'SUCCESS') {
      livePaidAmount.value = order.amount;
      stopPolling();
    } else if (eventType === 'ORDER_CLOSED') {
      stopPolling();
    } else if (eventType === 'REFUND' && refundAmount) {
      const refundedSoFar =
        computeRemainingRefundableCents(liveRefundedAmount.value, '0.00') +
        Math.round(Number(refundAmount) * 100);
      liveRefundedAmount.value = formatCentsToYuan(refundedSoFar);
    }
    lastMockFeedback.value = `已触发 ${eventType} 回调（HTTP ${res.notifyHttpStatus}），当前订单态：${resolveOrderStatusMeta(res.orderStatus).label} / ${resolveOrderRefundStatusMeta(res.orderRefundStatus).label}`;
    ElMessage.success('MOCK 模拟回调已执行');
    emit('activity');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      submitError.value = resolveContextualErrorMessage(error, '触发 MOCK 模拟回调失败');
    } else {
      submitError.value = resolveContextualErrorMessage(error, '触发 MOCK 模拟回调未通过');
    }
  } finally {
    mockBusyEvent.value = '';
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      ensureDefaultMerchant();
    } else {
      stopPolling();
    }
  },
);

watch(
  () => props.merchantOptions,
  () => {
    if (visible.value) {
      ensureDefaultMerchant();
    }
  },
);

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <el-dialog
    v-model="visible"
    title="沙箱收银测试"
    width="640px"
    :close-on-click-modal="false"
    @closed="handleDialogClosed"
  >
    <div data-testid="pay-sandbox-dialog" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="pay-sandbox-error" />

      <el-alert
        v-if="merchantOptions.length === 0"
        type="warning"
        :closable="false"
        show-icon
        title="当前租户暂无启用态支付商户，请先在「商户通道配置」页签新增并启用商户。"
      />

      <el-form label-width="104px">
        <el-form-item label="测试商户">
          <el-select
            v-model="form.merchantId"
            data-testid="pay-sandbox-merchant-select"
            class="w-full"
            placeholder="请选择启用态支付商户"
            @change="handleMerchantChange"
          >
            <el-option
              v-for="item in merchantOptions"
              :key="item.id"
              :label="`${item.merchantName} (${item.merchantCode}) · ${resolvePayChannelMeta(item.channelType).label}`"
              :value="item.id"
            />
          </el-select>
        </el-form-item>

        <div class="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <el-form-item label="交易场景">
            <el-select v-model="form.tradeScene" class="w-full">
              <el-option
                v-for="item in PAY_TRADE_SCENE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="试单金额(元)">
            <div class="flex w-full flex-col gap-1">
              <el-input
                v-model="form.amount"
                data-testid="pay-sandbox-amount-input"
                class="tabular-nums"
                inputmode="decimal"
                placeholder="例如：0.01"
                :aria-invalid="Boolean(amountValidationError)"
              />
              <span
                v-if="amountValidationError"
                role="alert"
                class="text-xs text-[var(--solid-danger)]"
              >
                {{ amountValidationError }}
              </span>
              <span
                v-else-if="selectedMerchant && selectedMerchant.channelType !== 'MOCK'"
                class="text-xs text-ink-muted"
              >
                真实微信/支付宝通道单笔试单上限 1.00 元
              </span>
            </div>
          </el-form-item>
        </div>

        <el-form-item label="订单标题">
          <el-input v-model="form.subject" maxlength="128" clearable placeholder="支付中心沙箱试单" />
        </el-form-item>

        <div class="flex justify-end">
          <el-button
            data-testid="pay-sandbox-create-btn"
            native-type="button"
            type="primary"
            :loading="creating"
            :disabled="merchantOptions.length === 0 || Boolean(amountValidationError)"
            @click="handleCreateOrder"
          >
            发起试单并生成收银码
          </el-button>
        </div>
      </el-form>

      <div
        v-if="sandboxOrder"
        class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
      >
        <div
          data-testid="pay-sandbox-order-status"
          role="status"
          aria-live="polite"
          class="flex flex-wrap items-center justify-between gap-2"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-mono-data text-xs font-medium text-ink">
              {{ sandboxOrder.payOrderNo }}
            </span>
            <el-tag
              size="small"
              :type="resolveOrderStatusMeta(liveOrderStatus).tagType"
              :effect="resolveOrderStatusMeta(liveOrderStatus).effect"
            >
              {{ resolveOrderStatusMeta(liveOrderStatus).label }}
            </el-tag>
            <el-tag
              v-if="liveRefundStatus !== 'NONE'"
              size="small"
              :type="resolveOrderRefundStatusMeta(liveRefundStatus).tagType"
              :effect="resolveOrderRefundStatusMeta(liveRefundStatus).effect"
            >
              {{ resolveOrderRefundStatusMeta(liveRefundStatus).label }}
            </el-tag>
          </div>
          <div class="flex items-center gap-2 text-xs text-ink-secondary">
            <span class="tabular-nums font-medium text-ink">
              {{ formatMoney(sandboxOrder.amount) }}
            </span>
            <span v-if="pollingActive" class="text-primary">每 2s 轮询状态中...</span>
          </div>
        </div>

        <div class="flex flex-col items-center gap-2.5 sm:flex-row sm:items-start">
          <div
            data-testid="pay-sandbox-qrcode"
            class="flex shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-border-subtle bg-surface p-2"
          >
            <AtengQRCode
              v-if="qrCodeValue"
              :value="qrCodeValue"
              type="svg"
              preset="standard"
              :width="180"
              :height="180"
              :margin="8"
            />
            <span v-else class="px-4 py-12 text-xs text-ink-muted">当前场景无扫码链接</span>
          </div>

          <div class="flex min-w-0 flex-1 flex-col gap-2 text-xs text-ink-secondary">
            <div>
              <span>渠道与商户：</span>
              <span class="font-mono-data text-ink">
                {{ resolvePayChannelMeta(sandboxOrder.channelType).label }} /
                {{ sandboxOrder.merchantCode }}
              </span>
            </div>
            <div>
              <span>过期时间：</span>
              <span class="tabular-nums text-ink">{{ sandboxOrder.expireTime || '--' }}</span>
            </div>
            <div v-if="qrCodeValue" class="flex flex-col gap-1">
              <span>付款二维码内容：</span>
              <div class="flex items-center gap-2">
                <el-input :model-value="qrCodeValue" readonly size="small" class="font-mono-data" />
                <el-button
                  native-type="button"
                  size="small"
                  plain
                  :icon="CopyDocument"
                  aria-label="复制付款二维码内容"
                  @click="handleCopyPayLink"
                >
                  复制
                </el-button>
              </div>
            </div>
            <div
              v-if="lastMockFeedback"
              role="status"
              aria-live="polite"
              class="rounded-[var(--solid-radius-sm)] border border-[var(--solid-success-border)] bg-[var(--solid-success-soft)] px-2.5 py-1.5 text-xs text-[var(--solid-success)]"
            >
              {{ lastMockFeedback }}
            </div>
          </div>
        </div>

        <div
          v-if="isMockSandboxOrder"
          class="flex flex-wrap items-center justify-end gap-2 border-t border-border-subtle pt-3"
        >
          <el-button
            data-testid="pay-sandbox-mock-pay-btn"
            native-type="button"
            type="success"
            size="small"
            :loading="mockBusyEvent === 'PAYMENT'"
            :disabled="!canMockPay"
            @click="handleTriggerMock('PAYMENT')"
          >
            模拟支付成功
          </el-button>
          <el-button
            data-testid="pay-sandbox-mock-close-btn"
            native-type="button"
            type="warning"
            size="small"
            :loading="mockBusyEvent === 'ORDER_CLOSED'"
            :disabled="!canMockClose"
            @click="handleTriggerMock('ORDER_CLOSED')"
          >
            模拟超时关单
          </el-button>
          <el-button
            data-testid="pay-sandbox-mock-refund-btn"
            native-type="button"
            type="danger"
            plain
            size="small"
            :loading="mockBusyEvent === 'REFUND'"
            :disabled="!canMockRefund"
            @click="handleTriggerMock('REFUND')"
          >
            模拟部分退款
          </el-button>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button native-type="button" @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<style scoped></style>
