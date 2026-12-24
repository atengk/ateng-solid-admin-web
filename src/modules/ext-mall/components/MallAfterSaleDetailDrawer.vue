<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElForm,
  ElFormItem,
  ElImage,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElRadio,
  ElRadioGroup,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useAuthStore } from '@/stores/auth';
import {
  auditMallAfterSale,
  confirmMallAfterSaleReceive,
  getMallAfterSaleDetail,
  syncMallAfterSaleRefund,
  type MallAfterSaleAdminDetailVO,
  type MallOrderItemVO,
} from '../api/mall';
import {
  MALL_PERMS,
  formatMallAmount,
  resolveAfterSaleStatusMeta,
  resolveAfterSaleTypeMeta,
  resolveOrderStatusMeta,
  resolvePayChannelLabel,
} from '../mallHelper';

/**
 * 后台商城售后退款详情与处理抽屉（820px）：
 * 渲染 2 小时 inline 预签名私有凭证图预览、买家退货物流与退款失败原因提示；
 * 按状态与权限动态呈现审核表单（含退货说明填写）、确认收到退货并退款及手动同步退款状态操作。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallAfterSaleDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标售后单主键。 */
  afterSaleId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'updated'): void;
}>();

const authStore = useAuthStore();
const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const canAudit = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.AFTER_SALE_AUDIT));
const canConfirmReceive = computed<boolean>(() =>
  authStore.hasPermission(MALL_PERMS.AFTER_SALE_CONFIRM_RECEIVE),
);
const canSyncRefund = computed<boolean>(() =>
  authStore.hasPermission(MALL_PERMS.AFTER_SALE_SYNC_REFUND),
);

const detail = ref<MallAfterSaleAdminDetailVO | null>(null);
const actionLoading = ref<boolean>(false);

const auditForm = reactive({
  approved: true,
  auditRemark: '',
  returnInstructions: '',
});

const {
  detailLoading,
  detailLoadFailed,
  detailReady,
  submitError,
  resetDialogState,
  recordSubmitError,
  runDetailLoad,
} = useDetailDialogState();

const isReturnRefund = computed<boolean>(() => detail.value?.afterSaleType === 'RETURN_REFUND');

const showAuditPanel = computed<boolean>(
  () => detail.value?.status === 'APPLIED' && canAudit.value,
);

const showConfirmReceiveAction = computed<boolean>(
  () =>
    detail.value?.status === 'APPROVED' &&
    detail.value?.afterSaleType === 'RETURN_REFUND' &&
    canConfirmReceive.value,
);

const showSyncRefundAction = computed<boolean>(
  () => detail.value?.status === 'REFUNDING' && canSyncRefund.value,
);

function asOrderItem(row: unknown): MallOrderItemVO {
  return row as MallOrderItemVO;
}

function syncFromDetail(data: MallAfterSaleAdminDetailVO): void {
  detail.value = data;
  auditForm.approved = true;
  auditForm.auditRemark = '';
  auditForm.returnInstructions = data.returnInstructions ?? '';
}

async function loadDetail(): Promise<void> {
  const targetId = props.afterSaleId?.trim();
  if (!targetId) {
    detail.value = null;
    return;
  }
  await runDetailLoad({
    loader: () => getMallAfterSaleDetail(targetId),
    onLoaded: syncFromDetail,
    errorFallback: '加载售后详情失败，请关闭后重试',
  });
}

function handleClosed(): void {
  resetDialogState();
  detail.value = null;
  actionLoading.value = false;
  auditForm.approved = true;
  auditForm.auditRemark = '';
  auditForm.returnInstructions = '';
}

async function handleAuditSubmit(): Promise<void> {
  if (!detail.value || !canAudit.value || actionLoading.value) {
    return;
  }
  actionLoading.value = true;
  submitError.value = '';
  try {
    const updated = await auditMallAfterSale(detail.value.id, {
      approved: auditForm.approved,
      auditRemark: auditForm.auditRemark.trim() || null,
      returnInstructions:
        auditForm.approved && isReturnRefund.value
          ? auditForm.returnInstructions.trim() || null
          : null,
    });
    syncFromDetail(updated);
    ElMessage.success(
      auditForm.approved
        ? isReturnRefund.value
          ? '已同意退货退款申请，等待买家退回'
          : '已同意仅退款申请并触发原路退款'
        : '已驳回该售后申请',
    );
    emit('updated');
  } catch (error) {
    recordSubmitError(error, '提交售后审核失败，请核对售后状态');
  } finally {
    actionLoading.value = false;
  }
}

async function handleConfirmReceive(): Promise<void> {
  if (!detail.value || !canConfirmReceive.value || actionLoading.value) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认已收到售后单【${detail.value.afterSaleNo}】的退货包裹并发起原路退款 ${formatMallAmount(detail.value.refundAmount)} 吗？退货实物需人工质检，系统不会自动回补商品库存。`,
      '确认退货收货并退款',
      {
        type: 'warning',
        confirmButtonText: '确认收货并退款',
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }
  actionLoading.value = true;
  submitError.value = '';
  try {
    const updated = await confirmMallAfterSaleReceive(detail.value.id);
    syncFromDetail(updated);
    ElMessage.success('已确认退货收货并触发原路退款');
    emit('updated');
  } catch (error) {
    recordSubmitError(error, '确认退货并退款失败，请稍后重试');
  } finally {
    actionLoading.value = false;
  }
}

async function handleSyncRefund(): Promise<void> {
  if (!detail.value || !canSyncRefund.value || actionLoading.value) {
    return;
  }
  actionLoading.value = true;
  submitError.value = '';
  try {
    const updated = await syncMallAfterSaleRefund(detail.value.id);
    syncFromDetail(updated);
    ElMessage.success('已同步最新退款状态');
    emit('updated');
  } catch (error) {
    recordSubmitError(error, '同步退款状态失败，请稍后重试');
  } finally {
    actionLoading.value = false;
  }
}

watch(
  () => [props.modelValue, props.afterSaleId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="售后退款详情"
    size="820px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="mall-after-sale-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="mall-after-sale-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="9" animated />

      <template v-else-if="detail">
        <el-alert
          v-if="detail.refundFailReason"
          data-testid="mall-after-sale-fail-alert"
          type="error"
          show-icon
          :closable="false"
          title="原路退款曾失败，支持重试发起"
          :description="`失败原因：${detail.refundFailReason}（已重试序号：${detail.retrySeq}）`"
        />

        <div
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <div class="flex flex-col gap-1">
            <span class="font-mono-data text-base font-semibold text-ink">
              {{ detail.afterSaleNo }}
            </span>
            <span class="font-mono-data text-xs text-ink-secondary">
              关联订单：{{ detail.orderNo }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <el-tag
              size="small"
              :type="resolveAfterSaleTypeMeta(detail.afterSaleType).tagType"
              :effect="resolveAfterSaleTypeMeta(detail.afterSaleType).effect"
            >
              {{ resolveAfterSaleTypeMeta(detail.afterSaleType).label }}
            </el-tag>
            <el-tag
              size="small"
              :type="resolveAfterSaleStatusMeta(detail.status).tagType"
              :effect="resolveAfterSaleStatusMeta(detail.status).effect"
            >
              {{ resolveAfterSaleStatusMeta(detail.status).label }}
            </el-tag>
            <span class="tabular-nums text-lg font-semibold text-ink">
              {{ formatMallAmount(detail.refundAmount) }}
            </span>
          </div>
        </div>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">售后与退款信息</h3>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="申请会员">
              <span class="text-xs text-ink">
                {{ detail.member?.nickname || '--' }}
                <span v-if="detail.member?.memberNo" class="font-mono-data text-ink-muted">
                  （{{ detail.member.memberNo }}）
                </span>
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="原订单状态">
              <el-tag
                v-if="detail.orderStatus"
                size="small"
                :type="resolveOrderStatusMeta(detail.orderStatus).tagType"
                :effect="resolveOrderStatusMeta(detail.orderStatus).effect"
              >
                {{ resolveOrderStatusMeta(detail.orderStatus).label }}
              </el-tag>
              <span v-else class="text-xs text-ink-muted">--</span>
            </el-descriptions-item>
            <el-descriptions-item label="申请原因" :span="2">
              <span class="text-xs text-ink">{{ detail.reason || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="补充说明" :span="2">
              <span class="text-xs text-ink">{{ detail.description || '无' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="退货收件说明" :span="2">
              <span class="text-xs text-ink">{{ detail.returnInstructions || '无' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="买家退货物流">
              <span class="font-mono-data text-xs text-ink">
                {{
                  detail.returnCompany
                    ? `${detail.returnCompany} · ${detail.returnNo || ''}`
                    : '尚未回填'
                }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="审核时间 / 意见">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.auditTime || '--' }} / {{ detail.auditRemark || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="支付退款单号">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{ detail.payRefundNo || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="幂等流水 / 重试次数">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{ detail.outRefundBizNo || '--' }}（R{{ detail.retrySeq }}）
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="原支付渠道 / 单号">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{ resolvePayChannelLabel(detail.payChannel) }} · {{ detail.payOrderNo || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="退款完成时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.refundTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="收货人明文快照" :span="2">
              <span class="text-xs text-ink">
                {{ detail.receiverName || '--' }} ·
                <span class="font-mono-data">{{ detail.receiverPhone || '--' }}</span> ·
                {{ detail.receiverRegion || '' }} {{ detail.receiverAddress || '' }}
              </span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="m-0 text-sm font-semibold text-ink">买家私有凭证图</h3>
            <span class="text-xs text-ink-muted">私有预签名预览链接有效期 2 小时，严禁外传。</span>
          </div>
          <div
            v-if="detail.evidenceUrls.length > 0"
            data-testid="mall-after-sale-evidence-list"
            class="flex flex-wrap gap-2"
          >
            <el-image
              v-for="(url, idx) in detail.evidenceUrls"
              :key="`${url}-${idx}`"
              :src="url"
              :preview-src-list="detail.evidenceUrls"
              :initial-index="idx"
              preview-teleported
              fit="cover"
              :alt="`售后私有凭证图 ${idx + 1}`"
              class="h-24 w-24 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle"
            />
          </div>
          <div
            v-else
            class="rounded-[var(--solid-radius-md)] border border-dashed border-border bg-surface-subtle p-3 text-xs text-ink-muted"
          >
            买家未上传凭证图片。
          </div>
        </section>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">关联订单商品快照</h3>
          <el-table :data="detail.items" border size="small" row-key="id">
            <el-table-column label="商品" min-width="200">
              <template #default="{ row }">
                <div class="flex flex-col">
                  <span class="text-xs font-medium text-ink">{{ asOrderItem(row).spuName }}</span>
                  <span class="text-xs text-ink-muted">{{ asOrderItem(row).specLabel }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="单价" width="96" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs">
                  {{ formatMallAmount(asOrderItem(row).unitPrice) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="qty" label="数量" width="76" align="right" />
            <el-table-column label="小计" width="104" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs font-medium">
                  {{ formatMallAmount(asOrderItem(row).subtotal) }}
                </span>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section
          v-if="showAuditPanel"
          data-testid="mall-after-sale-audit-panel"
          class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
        >
          <h3 class="m-0 text-sm font-semibold text-ink">售后审核处理</h3>
          <el-form label-width="112px">
            <el-form-item label="审核结论">
              <el-radio-group v-model="auditForm.approved" data-testid="mall-after-sale-audit-radio">
                <el-radio :value="true">
                  {{ isReturnRefund ? '同意退货退款' : '同意并立即原路退款' }}
                </el-radio>
                <el-radio :value="false">驳回申请</el-radio>
              </el-radio-group>
            </el-form-item>

            <el-form-item
              v-if="auditForm.approved && isReturnRefund"
              label="退货收件说明"
            >
              <el-input
                v-model="auditForm.returnInstructions"
                data-testid="mall-after-sale-return-instructions-input"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="填写退货收件人、联系电话、退货地址及包装注意事项"
              />
            </el-form-item>

            <el-form-item label="审核意见">
              <el-input
                v-model="auditForm.auditRemark"
                data-testid="mall-after-sale-audit-remark-input"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                :placeholder="auditForm.approved ? '选填审核说明' : '请填写驳回原因供买家核查'"
              />
            </el-form-item>

            <div class="flex justify-end">
              <el-button
                data-testid="mall-after-sale-audit-submit-btn"
                native-type="button"
                type="primary"
                :loading="actionLoading"
                @click="handleAuditSubmit"
              >
                提交审核结论
              </el-button>
            </div>
          </el-form>
        </section>

        <section
          v-else-if="showConfirmReceiveAction || showSyncRefundAction"
          class="flex flex-wrap items-center justify-end gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
        >
          <span v-if="showConfirmReceiveAction" class="mr-auto text-xs text-ink-secondary">
            请确认已收到退货包裹并完成质检；触发退款后系统不会自动回补商品库存。
          </span>
          <span v-else class="mr-auto text-xs text-ink-secondary">
            退款渠道处理中，可主动向支付中心查询同步最新终态。
          </span>

          <el-button
            v-if="showConfirmReceiveAction"
            data-testid="mall-after-sale-confirm-receive-btn"
            native-type="button"
            type="primary"
            :loading="actionLoading"
            @click="handleConfirmReceive"
          >
            确认收货并原路退款
          </el-button>

          <el-button
            v-if="showSyncRefundAction"
            data-testid="mall-after-sale-sync-refund-btn"
            native-type="button"
            type="warning"
            :loading="actionLoading"
            @click="handleSyncRefund"
          >
            手动同步退款状态
          </el-button>
        </section>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
