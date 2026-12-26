<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { createPageResult } from '@atengk/core';
import { AtengQueryForm, AtengTable, type AtengTableInstance } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  confirmMallAfterSaleReceive,
  getMallAfterSalePage,
  syncMallAfterSaleRefund,
  type MallAfterSaleAdminPageItemVO,
  type MallAfterSaleAdminPageQuery,
} from '../../api/mall';
import MallAfterSaleDetailDrawer from '../../components/MallAfterSaleDetailDrawer.vue';
import {
  MALL_AFTER_SALE_STATUS_OPTIONS,
  MALL_AFTER_SALE_TYPE_OPTIONS,
  MALL_PERMS,
  formatMallAmount,
  resolveAfterSaleStatusMeta,
  resolveAfterSaleTypeMeta,
} from '../../mallHelper';

/**
 * 后台商城整单售后退款台账页（ext/mall/after-sales/index · 菜单 67500）：
 * 支持售后类型与状态筛选，详情抽屉预览 2 小时预签名私有凭证与失败原因；
 * 按状态动态呈现审核、确认收到退货并退款及手动同步退款状态操作。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'ExtMallAfterSales' });

interface AfterSaleTableQuery
  extends Omit<MallAfterSaleAdminPageQuery, 'createTimeStart' | 'createTimeEnd'> {
  createTimeRange?: [string, string];
}

const STORAGE_KEY = 'ext:table:ext-mall-after-sales';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'payRefundNo', 'reason'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('mall') && authStore.hasPermission(MALL_PERMS.AFTER_SALE_LIST),
);
const canQueryDetail = computed<boolean>(() =>
  authStore.hasPermission(MALL_PERMS.AFTER_SALE_QUERY),
);
const canAudit = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.AFTER_SALE_AUDIT));
const canConfirmReceive = computed<boolean>(() =>
  authStore.hasPermission(MALL_PERMS.AFTER_SALE_CONFIRM_RECEIVE),
);
const canSyncRefund = computed<boolean>(() =>
  authStore.hasPermission(MALL_PERMS.AFTER_SALE_SYNC_REFUND),
);
const hasRowActions = computed<boolean>(
  () => canQueryDetail.value || canAudit.value || canConfirmReceive.value || canSyncRefund.value,
);

const tableRef = ref<AtengTableInstance<MallAfterSaleAdminPageItemVO>>();
const detailDrawerVisible = ref<boolean>(false);
const activeAfterSaleId = ref<string | undefined>(undefined);
const rowLoadingId = ref<string>('');

const pagination = usePagination<MallAfterSaleAdminPageItemVO, AfterSaleTableQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MallAfterSaleAdminPageItemVO>([], 0));
    }
    const { createTimeRange, afterSaleNo, orderNo, ...rest } = rawParams;
    return getMallAfterSalePage({
      ...rest,
      afterSaleNo: afterSaleNo?.trim() || undefined,
      orderNo: orderNo?.trim() || undefined,
      createTimeStart: createTimeRange?.[0] || undefined,
      createTimeEnd: createTimeRange?.[1] || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      afterSaleNo: undefined,
      orderNo: undefined,
      afterSaleType: undefined,
      status: undefined,
      createTimeRange: undefined,
    },
  },
);

let hasActivatedOnce = false;
onActivated(() => {
  if (!hasActivatedOnce) {
    hasActivatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void pagination.refresh();
  }
});

function asAfterSaleRow(row: unknown): MallAfterSaleAdminPageItemVO {
  return row as MallAfterSaleAdminPageItemVO;
}

function openDetailDrawer(row: MallAfterSaleAdminPageItemVO): void {
  activeAfterSaleId.value = row.id;
  detailDrawerVisible.value = true;
}

async function handleConfirmReceive(row: MallAfterSaleAdminPageItemVO): Promise<void> {
  if (!canConfirmReceive.value || rowLoadingId.value === row.id) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认已收到售后单【${row.afterSaleNo}】的退货包裹并原路退款 ${formatMallAmount(row.refundAmount)} 吗？系统不会自动回补商品库存。`,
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
  rowLoadingId.value = row.id;
  try {
    await confirmMallAfterSaleReceive(row.id);
    ElMessage.success('已确认退货并触发原路退款');
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '确认退货并退款失败，请稍后重试'));
    }
  } finally {
    rowLoadingId.value = '';
  }
}

async function handleSyncRefund(row: MallAfterSaleAdminPageItemVO): Promise<void> {
  if (!canSyncRefund.value || rowLoadingId.value === row.id) {
    return;
  }
  rowLoadingId.value = row.id;
  try {
    await syncMallAfterSaleRefund(row.id);
    ElMessage.success('已同步最新退款状态');
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '同步退款状态失败，请稍后重试'));
    }
  } finally {
    rowLoadingId.value = '';
  }
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-mall-after-sales-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="mall-after-sales-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无售后退款申请"
      search-empty-description="未检索到匹配的售后单"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="售后单号" prop="afterSaleNo">
            <el-input
              v-model="pagination.query.afterSaleNo"
              clearable
              class="font-mono-data"
              placeholder="输入售后单号"
            />
          </el-form-item>

          <el-form-item label="订单号" prop="orderNo">
            <el-input
              v-model="pagination.query.orderNo"
              clearable
              class="font-mono-data"
              placeholder="输入关联订单号"
            />
          </el-form-item>

          <el-form-item label="售后类型" prop="afterSaleType">
            <el-select v-model="pagination.query.afterSaleType" clearable placeholder="全部类型">
              <el-option
                v-for="item in MALL_AFTER_SALE_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="售后状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MALL_AFTER_SALE_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="申请时间" prop="createTimeRange">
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

      <el-table-column prop="id" label="售后 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asAfterSaleRow(row).id }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="afterSaleNo" label="售后单号" min-width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-medium text-ink">
            {{ asAfterSaleRow(row).afterSaleNo }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="orderNo" label="关联订单号" width="166" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asAfterSaleRow(row).orderNo }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="afterSaleType" label="售后类型" width="92" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveAfterSaleTypeMeta(asAfterSaleRow(row).afterSaleType).tagType"
            :effect="resolveAfterSaleTypeMeta(asAfterSaleRow(row).afterSaleType).effect"
          >
            {{ resolveAfterSaleTypeMeta(asAfterSaleRow(row).afterSaleType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="refundAmount" label="退款金额" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs font-medium text-ink">
            {{ formatMallAmount(asAfterSaleRow(row).refundAmount) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="售后状态" width="124" align="center">
        <template #default="{ row }">
          <div class="inline-flex flex-col items-center gap-1">
            <el-tag
              size="small"
              :type="resolveAfterSaleStatusMeta(asAfterSaleRow(row).status).tagType"
              :effect="resolveAfterSaleStatusMeta(asAfterSaleRow(row).status).effect"
            >
              {{ resolveAfterSaleStatusMeta(asAfterSaleRow(row).status).label }}
            </el-tag>
            <el-tag
              v-if="asAfterSaleRow(row).refundFailReason"
              size="small"
              type="danger"
              effect="plain"
            >
              退款失败
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="payRefundNo" label="支付退款单号" width="166" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asAfterSaleRow(row).payRefundNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="retrySeq" label="重试次数" width="76" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asAfterSaleRow(row).retrySeq }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="reason" label="申请原因" min-width="150" show-overflow-tooltip />

      <el-table-column prop="createTime" label="申请时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asAfterSaleRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="246"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-mall-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canQueryDetail"
              :data-testid="`mall-after-sale-detail-btn-${asAfterSaleRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asAfterSaleRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canAudit && asAfterSaleRow(row).status === 'APPLIED'"
              :data-testid="`mall-after-sale-audit-btn-${asAfterSaleRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="openDetailDrawer(asAfterSaleRow(row))"
            >
              审核
            </el-button>
            <el-button
              v-if="
                canConfirmReceive &&
                asAfterSaleRow(row).status === 'APPROVED' &&
                asAfterSaleRow(row).afterSaleType === 'RETURN_REFUND'
              "
              :data-testid="`mall-after-sale-confirm-btn-${asAfterSaleRow(row).id}`"
              native-type="button"
              type="success"
              link
              size="small"
              :loading="rowLoadingId === asAfterSaleRow(row).id"
              @click="handleConfirmReceive(asAfterSaleRow(row))"
            >
              确认收货退款
            </el-button>
            <el-button
              v-if="canSyncRefund && asAfterSaleRow(row).status === 'REFUNDING'"
              :data-testid="`mall-after-sale-sync-btn-${asAfterSaleRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              :loading="rowLoadingId === asAfterSaleRow(row).id"
              @click="handleSyncRefund(asAfterSaleRow(row))"
            >
              同步退款
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MallAfterSaleDetailDrawer
      v-model="detailDrawerVisible"
      :after-sale-id="activeAfterSaleId"
      @updated="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-mall-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
