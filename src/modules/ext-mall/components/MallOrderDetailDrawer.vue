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
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { useAuthStore } from '@/stores/auth';
import {
  getMallOrderDetail,
  updateMallOrderRemark,
  type MallOrderAdminDetailVO,
  type MallOrderAfterSaleSummaryVO,
  type MallOrderItemVO,
} from '../api/mall';
import {
  MALL_PERMS,
  copyTextToClipboard,
  formatMallAmount,
  resolveAfterSaleStatusMeta,
  resolveAfterSaleTypeMeta,
  resolveOrderAfterSaleMeta,
  resolveOrderStatusMeta,
  resolvePayChannelLabel,
} from '../mallHelper';

/**
 * 后台商城订单详情抽屉（800px）：
 * 遵循 ADR-0007 展示明文收货手机号供打单联络，高亮迟到支付异常告警，
 * 并展示不可变商品明细快照、关联售后记录与商家内部备注编辑。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallOrderDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标订单主键。 */
  orderId?: string;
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

const canEditRemark = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.ORDER_REMARK));

const detail = ref<MallOrderAdminDetailVO | null>(null);
const savingRemark = ref<boolean>(false);
const remarkForm = reactive({
  merchantRemark: '',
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

function asOrderItem(row: unknown): MallOrderItemVO {
  return row as MallOrderItemVO;
}

function asAfterSaleSummary(row: unknown): MallOrderAfterSaleSummaryVO {
  return row as MallOrderAfterSaleSummaryVO;
}

function syncFromDetail(data: MallOrderAdminDetailVO): void {
  detail.value = data;
  remarkForm.merchantRemark = data.merchantRemark ?? '';
}

async function loadDetail(): Promise<void> {
  const targetId = props.orderId?.trim();
  if (!targetId) {
    detail.value = null;
    return;
  }
  await runDetailLoad({
    loader: () => getMallOrderDetail(targetId),
    onLoaded: syncFromDetail,
    errorFallback: '加载订单详情失败，请关闭后重试',
  });
}

function handleClosed(): void {
  resetDialogState();
  detail.value = null;
  savingRemark.value = false;
  remarkForm.merchantRemark = '';
}

async function handleCopyPhone(): Promise<void> {
  const phone = detail.value?.receiverPhone?.trim();
  if (!phone) {
    return;
  }
  const ok = await copyTextToClipboard(phone);
  if (ok) {
    ElMessage.success('已复制收货手机号');
  } else {
    ElMessage.warning('剪贴板不可用，请手动选择复制');
  }
}

async function handleSaveRemark(): Promise<void> {
  if (!detail.value || !canEditRemark.value || savingRemark.value) {
    return;
  }
  savingRemark.value = true;
  submitError.value = '';
  try {
    const updated = await updateMallOrderRemark(detail.value.id, {
      merchantRemark: remarkForm.merchantRemark.trim() || null,
    });
    syncFromDetail(updated);
    ElMessage.success('已保存商家备注');
    emit('updated');
  } catch (error) {
    recordSubmitError(error, '保存商家备注失败，请稍后重试');
  } finally {
    savingRemark.value = false;
  }
}

watch(
  () => [props.modelValue, props.orderId] as const,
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
    title="订单详情"
    size="800px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="mall-order-detail-drawer" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="mall-order-detail-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="9" animated />

      <template v-else-if="detail">
        <el-alert
          v-if="detail.payAnomaly === 1"
          data-testid="mall-order-detail-anomaly-alert"
          type="error"
          show-icon
          :closable="false"
          title="高优告警：迟到支付异常，需人工核退"
          description="该订单已因超时关闭，但系统后续收到支付成功回调。系统不会静默自动出账，请核对下方支付单号并人工原路退款。"
        />

        <div
          class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <div class="flex flex-col gap-1">
            <span class="font-mono-data text-base font-semibold text-ink">
              {{ detail.orderNo }}
            </span>
            <span class="tabular-nums text-xs text-ink-secondary">
              下单时间：{{ detail.createTime || '--' }}
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <el-tag
              size="small"
              :type="resolveOrderStatusMeta(detail.status).tagType"
              :effect="resolveOrderStatusMeta(detail.status).effect"
            >
              {{ resolveOrderStatusMeta(detail.status).label }}
            </el-tag>
            <el-tag
              size="small"
              :type="resolveOrderAfterSaleMeta(detail.afterSaleStatus).tagType"
              :effect="resolveOrderAfterSaleMeta(detail.afterSaleStatus).effect"
            >
              {{ resolveOrderAfterSaleMeta(detail.afterSaleStatus).label }}
            </el-tag>
            <span class="tabular-nums text-lg font-semibold text-ink">
              {{ formatMallAmount(detail.payAmount) }}
            </span>
          </div>
        </div>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">收货与支付档案</h3>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="下单会员">
              <span class="text-xs text-ink">
                {{ detail.member?.nickname || '--' }}
                <span v-if="detail.member?.memberNo" class="font-mono-data text-ink-muted">
                  （{{ detail.member.memberNo }}）
                </span>
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="收货人">
              <span class="text-xs text-ink">{{ detail.receiverName || '--' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="明文收货手机号（打单联络）">
              <div class="flex items-center gap-2">
                <span data-testid="mall-order-detail-phone" class="font-mono-data text-xs text-ink">
                  {{ detail.receiverPhone || '--' }}
                </span>
                <el-button
                  v-if="detail.receiverPhone"
                  native-type="button"
                  type="primary"
                  link
                  size="small"
                  :icon="CopyDocument"
                  aria-label="复制收货手机号"
                  @click="handleCopyPhone"
                >
                  复制
                </el-button>
              </div>
            </el-descriptions-item>
            <el-descriptions-item label="金额拆解">
              <span class="tabular-nums text-xs text-ink">
                商品 {{ formatMallAmount(detail.goodsAmount) }} / 运费
                {{ formatMallAmount(detail.freightAmount) }} / 实付
                {{ formatMallAmount(detail.payAmount) }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="收货地址" :span="2">
              <span class="text-xs text-ink">
                {{ detail.receiverRegion }} {{ detail.receiverAddress }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="支付单号">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{ detail.payOrderNo || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="支付渠道 / 时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ resolvePayChannelLabel(detail.payChannel) }} / {{ detail.payTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="物流信息">
              <span class="font-mono-data text-xs text-ink-secondary">
                {{
                  detail.shipCompany
                    ? `${detail.shipCompany} · ${detail.shipNo || ''}`
                    : '尚未发货'
                }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="发货 / 收货时间">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.shipTime || '--' }} / {{ detail.receiveTime || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item v-if="detail.closeTime || detail.closeReason" label="关单信息" :span="2">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ detail.closeTime || '--' }} · {{ detail.closeReason || '--' }}
              </span>
            </el-descriptions-item>
            <el-descriptions-item label="买家留言" :span="2">
              <span class="text-xs text-ink">{{ detail.buyerRemark || '无' }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">不可变订单明细快照</h3>
          <el-table :data="detail.items" border size="small" row-key="id">
            <el-table-column label="商品" min-width="220">
              <template #default="{ row }">
                <div class="flex items-center gap-2">
                  <el-image
                    v-if="asOrderItem(row).imageUrl"
                    :src="asOrderItem(row).imageUrl"
                    fit="cover"
                    :alt="asOrderItem(row).spuName"
                    class="h-10 w-10 shrink-0 rounded-[var(--solid-radius-sm)] border border-border"
                  />
                  <div class="flex min-w-0 flex-col">
                    <span class="truncate text-xs font-medium text-ink">
                      {{ asOrderItem(row).spuName }}
                    </span>
                    <span class="truncate text-xs text-ink-muted">
                      {{ asOrderItem(row).specLabel }}
                    </span>
                  </div>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="单价" width="100" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs">
                  {{ formatMallAmount(asOrderItem(row).unitPrice) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="qty" label="数量" width="76" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs">× {{ asOrderItem(row).qty }}</span>
              </template>
            </el-table-column>
            <el-table-column label="小计" width="110" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs font-medium text-ink">
                  {{ formatMallAmount(asOrderItem(row).subtotal) }}
                </span>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section v-if="detail.afterSales.length > 0" class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">关联售后记录</h3>
          <el-table :data="detail.afterSales" border size="small" row-key="id">
            <el-table-column prop="afterSaleNo" label="售后单号" min-width="170">
              <template #default="{ row }">
                <span class="font-mono-data text-xs">{{ asAfterSaleSummary(row).afterSaleNo }}</span>
              </template>
            </el-table-column>
            <el-table-column label="售后类型" width="100" align="center">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="resolveAfterSaleTypeMeta(asAfterSaleSummary(row).afterSaleType).tagType"
                  :effect="resolveAfterSaleTypeMeta(asAfterSaleSummary(row).afterSaleType).effect"
                >
                  {{ resolveAfterSaleTypeMeta(asAfterSaleSummary(row).afterSaleType).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="110" align="center">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="resolveAfterSaleStatusMeta(asAfterSaleSummary(row).status).tagType"
                  :effect="resolveAfterSaleStatusMeta(asAfterSaleSummary(row).status).effect"
                >
                  {{ resolveAfterSaleStatusMeta(asAfterSaleSummary(row).status).label }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="退款金额" width="104" align="right">
              <template #default="{ row }">
                <span class="tabular-nums text-xs">
                  {{ formatMallAmount(asAfterSaleSummary(row).refundAmount) }}
                </span>
              </template>
            </el-table-column>
            <el-table-column prop="createTime" label="申请时间" width="152">
              <template #default="{ row }">
                <span class="tabular-nums text-xs text-ink-secondary">
                  {{ asAfterSaleSummary(row).createTime }}
                </span>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <section class="flex flex-col gap-2">
          <h3 class="m-0 text-sm font-semibold text-ink">商家内部备注</h3>
          <el-form
            v-if="canEditRemark"
            label-width="0"
            class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface p-3"
          >
            <el-form-item style="margin-bottom: 0">
              <el-input
                v-model="remarkForm.merchantRemark"
                data-testid="mall-order-remark-input"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                placeholder="仅后台运营可见的内部跟进或核退记录"
              />
            </el-form-item>
            <div class="flex justify-end">
              <el-button
                data-testid="mall-order-remark-save-btn"
                native-type="button"
                type="primary"
                :loading="savingRemark"
                @click="handleSaveRemark"
              >
                保存商家备注
              </el-button>
            </div>
          </el-form>
          <div
            v-else
            class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3 text-xs text-ink-secondary"
          >
            {{ detail.merchantRemark || '暂无商家备注' }}
          </div>
        </section>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
