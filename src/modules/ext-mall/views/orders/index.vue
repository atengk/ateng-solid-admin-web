<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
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
import {
  getMallOrderPage,
  type MallOrderAdminPageItemVO,
  type MallOrderAdminPageQuery,
} from '../../api/mall';
import MallOrderDetailDrawer from '../../components/MallOrderDetailDrawer.vue';
import MallOrderShipDialog from '../../components/MallOrderShipDialog.vue';
import {
  MALL_EXACT_PHONE_HINT,
  MALL_EXACT_PHONE_PLACEHOLDER,
  MALL_ORDER_AFTER_SALE_STATUS_OPTIONS,
  MALL_ORDER_STATUS_OPTIONS,
  MALL_PAY_ANOMALY_OPTIONS,
  MALL_PERMS,
  formatMallAmount,
  formatMallReceiverPhoneDisplay,
  resolveOrderAfterSaleMeta,
  resolveOrderStatusMeta,
} from '../../mallHelper';

/**
 * 后台商城订单履约管理页（ext/mall/orders/index · 菜单 67400）：
 * 明确标注完整 11 位收货手机号精确查询，列表高亮迟到支付异常徽标与正交售后状态；
 * PENDING_SHIP 无在途售后展示发货按钮，SHIPPED 展示修正物流弹窗。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'ExtMallOrders' });

interface OrderTableQuery
  extends Omit<MallOrderAdminPageQuery, 'createTimeStart' | 'createTimeEnd'> {
  createTimeRange?: [string, string];
}

const STORAGE_KEY = 'ext:table:ext-mall-orders';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'payOrderNo', 'merchantRemark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('mall') && authStore.hasPermission(MALL_PERMS.ORDER_LIST),
);
const canQueryDetail = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.ORDER_QUERY));
const canShip = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.ORDER_SHIP));
const hasRowActions = computed<boolean>(() => canQueryDetail.value || canShip.value);

const tableRef = ref<AtengTableInstance<MallOrderAdminPageItemVO>>();
const detailDrawerVisible = ref<boolean>(false);
const activeOrderId = ref<string | undefined>(undefined);

const shipDialogVisible = ref<boolean>(false);
const shipDialogMode = ref<'ship' | 'logistics'>('ship');
const activeShipOrder = ref<MallOrderAdminPageItemVO | null>(null);

const pagination = usePagination<MallOrderAdminPageItemVO, OrderTableQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MallOrderAdminPageItemVO>([], 0));
    }
    const { createTimeRange, orderNo, receiverPhone, ...rest } = rawParams;
    return getMallOrderPage({
      ...rest,
      orderNo: orderNo?.trim() || undefined,
      receiverPhone: receiverPhone?.trim() || undefined,
      createTimeStart: createTimeRange?.[0] || undefined,
      createTimeEnd: createTimeRange?.[1] || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      orderNo: undefined,
      receiverPhone: undefined,
      status: undefined,
      afterSaleStatus: undefined,
      payAnomaly: undefined,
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

function asOrderRow(row: unknown): MallOrderAdminPageItemVO {
  return row as MallOrderAdminPageItemVO;
}

function canShowShipBtn(row: MallOrderAdminPageItemVO): boolean {
  return canShip.value && row.status === 'PENDING_SHIP' && row.afterSaleStatus === 'NONE';
}

function canShowLogisticsBtn(row: MallOrderAdminPageItemVO): boolean {
  return canShip.value && row.status === 'SHIPPED';
}

function openDetailDrawer(row: MallOrderAdminPageItemVO): void {
  activeOrderId.value = row.id;
  detailDrawerVisible.value = true;
}

function openShipDialog(row: MallOrderAdminPageItemVO, mode: 'ship' | 'logistics'): void {
  shipDialogMode.value = mode;
  activeShipOrder.value = row;
  shipDialogVisible.value = true;
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-mall-orders-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="mall-orders-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无商城订单"
      search-empty-description="未检索到匹配的商城订单"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="订单号" prop="orderNo">
            <el-input
              v-model="pagination.query.orderNo"
              clearable
              class="font-mono-data"
              placeholder="输入商城订单号"
            />
          </el-form-item>

          <el-form-item label="收货手机号" prop="receiverPhone">
            <el-input
              v-model="pagination.query.receiverPhone"
              data-testid="mall-orders-query-phone"
              clearable
              maxlength="11"
              inputmode="numeric"
              class="font-mono-data"
              :placeholder="MALL_EXACT_PHONE_PLACEHOLDER"
            />
          </el-form-item>

          <el-form-item label="订单状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MALL_ORDER_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="售后状态" prop="afterSaleStatus">
            <el-select v-model="pagination.query.afterSaleStatus" clearable placeholder="全部售后态">
              <el-option
                v-for="item in MALL_ORDER_AFTER_SALE_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="支付异常" prop="payAnomaly">
            <el-select v-model="pagination.query.payAnomaly" clearable placeholder="全部订单">
              <el-option
                v-for="item in MALL_PAY_ANOMALY_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="下单时间" prop="createTimeRange">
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

      <template #toolbar-left>
        <p data-testid="mall-orders-phone-hint" class="m-0 text-xs text-ink-secondary">
          {{ MALL_EXACT_PHONE_HINT }}；列表中手机号已动态脱敏，详情抽屉按 ADR-0007 展示明文。
        </p>
      </template>

      <el-table-column prop="id" label="订单 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asOrderRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="orderNo" label="订单号" min-width="196" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="font-mono-data text-xs font-medium text-ink">
              {{ asOrderRow(row).orderNo }}
            </span>
            <el-tag
              v-if="asOrderRow(row).payAnomaly === 1"
              :data-testid="`mall-order-anomaly-badge-${asOrderRow(row).id}`"
              size="small"
              type="danger"
              effect="dark"
            >
              迟到支付异常
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="firstItemName" label="商品摘要" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col leading-tight">
            <span class="truncate text-xs text-ink">
              {{ asOrderRow(row).firstItemName || '--' }}
            </span>
            <span class="tabular-nums text-[11px] text-ink-muted">
              共 {{ asOrderRow(row).itemCount }} 件
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="payAmount" label="实付金额" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs font-medium text-ink">
            {{ formatMallAmount(asOrderRow(row).payAmount) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="receiverName" label="收货人" width="84" show-overflow-tooltip />

      <el-table-column prop="receiverPhone" label="收货手机号" width="120">
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ formatMallReceiverPhoneDisplay(asOrderRow(row).receiverPhone) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="payOrderNo" label="支付单号" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asOrderRow(row).payOrderNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="主状态" width="88" align="center">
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

      <el-table-column prop="afterSaleStatus" label="售后态" width="88" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveOrderAfterSaleMeta(asOrderRow(row).afterSaleStatus).tagType"
            :effect="resolveOrderAfterSaleMeta(asOrderRow(row).afterSaleStatus).effect"
          >
            {{ resolveOrderAfterSaleMeta(asOrderRow(row).afterSaleStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="merchantRemark" label="商家备注" min-width="140" show-overflow-tooltip />

      <el-table-column prop="createTime" label="下单时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asOrderRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="146"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-mall-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canQueryDetail"
              :data-testid="`mall-order-detail-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asOrderRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canShowShipBtn(asOrderRow(row))"
              :data-testid="`mall-order-ship-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="success"
              link
              size="small"
              @click="openShipDialog(asOrderRow(row), 'ship')"
            >
              发货
            </el-button>
            <el-button
              v-else-if="canShowLogisticsBtn(asOrderRow(row))"
              :data-testid="`mall-order-logistics-btn-${asOrderRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="openShipDialog(asOrderRow(row), 'logistics')"
            >
              修正物流
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MallOrderDetailDrawer
      v-model="detailDrawerVisible"
      :order-id="activeOrderId"
      @updated="pagination.refresh"
    />

    <MallOrderShipDialog
      v-model="shipDialogVisible"
      :mode="shipDialogMode"
      :order="activeShipOrder"
      @submitted="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-mall-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
