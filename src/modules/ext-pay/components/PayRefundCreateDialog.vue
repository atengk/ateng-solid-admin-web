<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { ElButton, ElForm, ElFormItem, ElInput, ElMessage, type FormInstance } from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { createPayRefund } from '../api/pay';
import {
  computeRemainingRefundableCents,
  formatCentsToYuan,
  formatMoney,
  validateRefundAmount,
} from '../payHelper';

/**
 * 发起原路退款受控弹窗：
 * 以整数分精确计算订单剩余可退余额并实时拦截超退输入，支持快捷填入全部可退余额与幂等流水号。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayRefundCreateDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标平台支付单号。 */
  payOrderNo: string;
  /** 订单实付金额（元）。 */
  paidAmount: string;
  /** 订单累计已退金额（元）。 */
  refundedAmount: string;
  /** 服务端计算的剩余可退余额（可选）。 */
  refundableAmount?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'refunded'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const formRef = ref<FormInstance>();
const submitError = ref<string>('');
const form = reactive({
  refundAmount: '',
  outRefundBizNo: '',
  reason: '',
});

const remainingCents = computed<number>(() => {
  if (props.refundableAmount !== undefined && props.refundableAmount !== '') {
    return computeRemainingRefundableCents(props.refundableAmount, '0.00');
  }
  return computeRemainingRefundableCents(props.paidAmount, props.refundedAmount);
});

const remainingYuan = computed<string>(() => formatCentsToYuan(remainingCents.value));

const amountError = computed<string>(() => {
  if (!form.refundAmount.trim()) {
    return '';
  }
  return validateRefundAmount(form.refundAmount, remainingYuan.value);
});

function resetForm(): void {
  submitError.value = '';
  form.refundAmount = '';
  form.outRefundBizNo = '';
  form.reason = '';
  formRef.value?.clearValidate();
}

function fillMaxRefundAmount(): void {
  if (remainingCents.value > 0) {
    form.refundAmount = remainingYuan.value;
    submitError.value = '';
  }
}

async function handleBeforeConfirm(): Promise<boolean> {
  submitError.value = '';
  const validationMessage = validateRefundAmount(form.refundAmount, remainingYuan.value);
  if (validationMessage) {
    submitError.value = validationMessage;
    return false;
  }

  try {
    await createPayRefund({
      payOrderNo: props.payOrderNo,
      refundAmount: form.refundAmount.trim(),
      outRefundBizNo: form.outRefundBizNo.trim() || null,
      reason: form.reason.trim() || null,
    });
    ElMessage.success('原路退款申请已提交');
    emit('refunded');
    return true;
  } catch (error) {
    const message = resolveContextualErrorMessage(error, '发起原路退款失败，请核对可退余额后重试');
    submitError.value = message;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(message);
    }
    return false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      resetForm();
      if (remainingCents.value > 0) {
        form.refundAmount = remainingYuan.value;
      }
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="发起原路退款"
    width="480px"
    :form-ref="formRef"
    :before-confirm="handleBeforeConfirm"
    @closed="resetForm"
  >
    <div data-testid="pay-refund-create-dialog" class="flex flex-col gap-3">
      <FormErrorBanner :message="submitError" test-id="pay-refund-create-error" />

      <div
        class="grid grid-cols-3 gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs"
      >
        <div class="flex flex-col gap-0.5">
          <span class="text-ink-muted">实付金额</span>
          <span class="tabular-nums font-medium text-ink">{{ formatMoney(paidAmount) }}</span>
        </div>
        <div class="flex flex-col gap-0.5">
          <span class="text-ink-muted">已退金额</span>
          <span class="tabular-nums font-medium text-ink">{{ formatMoney(refundedAmount) }}</span>
        </div>
        <div class="flex flex-col gap-0.5">
          <span class="text-ink-muted">剩余可退</span>
          <span class="tabular-nums font-semibold text-primary">
            {{ formatMoney(remainingYuan) }}
          </span>
        </div>
      </div>

      <el-form ref="formRef" :model="form" label-width="112px">
        <el-form-item label="关联支付单号">
          <span class="font-mono-data text-xs text-ink">{{ payOrderNo }}</span>
        </el-form-item>

        <el-form-item label="退款金额(元)" required>
          <div class="flex w-full flex-col gap-1">
            <div class="flex items-center gap-2">
              <el-input
                v-model="form.refundAmount"
                data-testid="pay-refund-amount-input"
                class="tabular-nums flex-1"
                inputmode="decimal"
                placeholder="最多两位小数"
                :aria-invalid="Boolean(amountError)"
              />
              <el-button
                native-type="button"
                size="small"
                plain
                :disabled="remainingCents <= 0"
                @click="fillMaxRefundAmount"
              >
                全额可退
              </el-button>
            </div>
            <span v-if="amountError" role="alert" class="text-xs text-[var(--solid-danger)]">
              {{ amountError }}
            </span>
          </div>
        </el-form-item>

        <el-form-item label="幂等退款流水">
          <el-input
            v-model="form.outRefundBizNo"
            maxlength="64"
            clearable
            class="font-mono-data"
            placeholder="可选，同单防重复申请退款"
          />
        </el-form-item>

        <el-form-item label="退款原因">
          <el-input
            v-model="form.reason"
            type="textarea"
            :rows="2"
            maxlength="256"
            show-word-limit
            placeholder="可选填写退款原因说明"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ confirm, cancel, loading }">
      <el-button native-type="button" @click="cancel">取消</el-button>
      <el-button
        data-testid="pay-refund-submit-btn"
        native-type="button"
        type="danger"
        :loading="loading"
        :disabled="remainingCents <= 0 || Boolean(amountError)"
        @click="confirm"
      >
        确认发起退款
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
