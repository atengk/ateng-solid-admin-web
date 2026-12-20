<script setup lang="ts">
import { ref } from 'vue';
import {
  ElButton,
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
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getPayRefundPage,
  syncPayRefund,
  type PayMerchantOptionVO,
  type PayRefundItemVO,
  type PayRefundPageQuery,
} from '../api/pay';
import {
  PAY_CHANNEL_OPTIONS,
  PAY_REFUND_STATUS_OPTIONS,
  formatMoney,
  resolvePayChannelMeta,
  resolveRefundStatusMeta,
} from '../payHelper';

/**
 * 退款单台账页签（Tab 3）：
 * 支持按退款单号/支付单号/渠道/商户/状态检索，点击关联支付单号跳转查看订单详情抽屉，
 * 并对 PENDING 状态退款单开放主动查退同步。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayRefundTab' });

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
}>();

const STORAGE_KEY = 'ext:table:ext-pay-refunds';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'outRefundBizNo', 'channelRefundNo', 'failReason'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const tableRef = ref<AtengTableInstance<PayRefundItemVO>>();
const syncingId = ref<string>('');

const pagination = usePagination<PayRefundItemVO, PayRefundPageQuery>(
  params => getPayRefundPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      refundNo: undefined,
      payOrderNo: undefined,
      channelType: undefined,
      merchantId: undefined,
      status: undefined,
    },
  },
);

function asRefundRow(row: unknown): PayRefundItemVO {
  return row as PayRefundItemVO;
}

async function handleSyncRefund(row: PayRefundItemVO): Promise<void> {
  if (syncingId.value) {
    return;
  }
  syncingId.value = row.id;
  try {
    await syncPayRefund(row.id);
    ElMessage.success(`已同步退款单【${row.refundNo}】状态`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '同步退款单状态失败，请稍后重试'));
    }
  } finally {
    syncingId.value = '';
  }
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
      data-testid="pay-refund-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无退款记录"
      search-empty-description="未检索到匹配的退款单"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="退款单号" prop="refundNo">
            <el-input
              v-model="pagination.query.refundNo"
              clearable
              class="font-mono-data"
              placeholder="请输入平台退款单号"
            />
          </el-form-item>

          <el-form-item label="支付单号" prop="payOrderNo">
            <el-input
              v-model="pagination.query.payOrderNo"
              clearable
              class="font-mono-data"
              placeholder="请输入关联支付单号"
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

          <el-form-item label="退款状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in PAY_REFUND_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="退款 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asRefundRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="refundNo" label="平台退款单号" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-medium text-ink">
            {{ asRefundRow(row).refundNo }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="payOrderNo" label="关联支付单号" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <el-button
            native-type="button"
            type="primary"
            link
            size="small"
            class="font-mono-data"
            @click="emit('view-order', asRefundRow(row).payOrderId)"
          >
            {{ asRefundRow(row).payOrderNo }}
          </el-button>
        </template>
      </el-table-column>

      <el-table-column prop="outRefundBizNo" label="外部幂等流水" width="156" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asRefundRow(row).outRefundBizNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="渠道"
        width="124"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolvePayChannelMeta(asRefundRow(row).channelType).tagType"
            :effect="resolvePayChannelMeta(asRefundRow(row).channelType).effect"
          >
            {{ resolvePayChannelMeta(asRefundRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="refundAmount" label="退款金额" width="112" align="right">
        <template #default="{ row }">
          <span class="tabular-nums font-medium text-ink">
            {{ formatMoney(asRefundRow(row).refundAmount) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="98"
        align="center"
        :show-overflow-tooltip="false"
      >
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

      <el-table-column prop="channelRefundNo" label="渠道退款号" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asRefundRow(row).channelRefundNo || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="reason" label="退款原因" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          {{ asRefundRow(row).reason || '--' }}
        </template>
      </el-table-column>

      <el-table-column prop="failReason" label="失败摘要" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-[var(--solid-danger)]">
            {{ asRefundRow(row).failReason || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="refundTime" label="退款时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRefundRow(row).refundTime || asRefundRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-pay-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              @click="emit('view-order', asRefundRow(row).payOrderId)"
            >
              查看订单
            </el-button>
            <el-button
              v-if="asRefundRow(row).status === 'PENDING'"
              :data-testid="`pay-refund-sync-btn-${asRefundRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :loading="syncingId === asRefundRow(row).id"
              @click="handleSyncRefund(asRefundRow(row))"
            >
              查退
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>
  </div>
</template>

<style scoped>
.ext-pay-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
