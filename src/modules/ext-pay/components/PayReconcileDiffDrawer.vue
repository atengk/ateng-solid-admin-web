<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElPagination,
  ElRadioButton,
  ElRadioGroup,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getPayReconcileDiffPage,
  handlePayReconcileDiff,
  syncFixPayReconcileDiff,
  type PayReconcileBatchVO,
  type PayReconcileDiffType,
  type PayReconcileDiffVO,
  type PayReconcileHandleStatus,
} from '../api/pay';
import {
  PAY_PERMS,
  RECONCILE_DIFF_TYPE_OPTIONS,
  RECONCILE_HANDLE_STATUS_OPTIONS,
  canSyncFixReconcileDiff,
  formatMoney,
  resolvePayChannelMeta,
  resolveReconcileDiffTypeMeta,
  resolveReconcileHandleStatusMeta,
} from '../payHelper';

/**
 * 日终对账差异明细抽屉（880px）：
 * 支持按差异类型、处置状态与订单号筛选，对 STATUS_MISMATCH 提供一键「实时复核补账」，
 * 对全部 PENDING 差异提供强制备注的人工核销（HANDLED / IGNORED）处置闭环。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayReconcileDiffDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标对账批次信息。 */
  batch: PayReconcileBatchVO | null;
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

const canOperate = computed<boolean>(() => authStore.hasPermission(PAY_PERMS.RECONCILE_OPERATE));

const loading = ref<boolean>(false);
const syncingDiffId = ref<string>('');
const records = ref<PayReconcileDiffVO[]>([]);
const total = ref<number>(0);
const currentPage = ref<number>(1);
const pageSize = ref<number>(10);

const filters = reactive<{
  diffType?: PayReconcileDiffType;
  handleStatus?: PayReconcileHandleStatus;
  payOrderNo: string;
}>({
  diffType: undefined,
  handleStatus: undefined,
  payOrderNo: '',
});

const handleDialogVisible = ref<boolean>(false);
const handleSubmitting = ref<boolean>(false);
const handleError = ref<string>('');
const activeDiff = ref<PayReconcileDiffVO | null>(null);
const handleForm = reactive<{
  handleStatus: 'HANDLED' | 'IGNORED';
  handleRemark: string;
}>({
  handleStatus: 'HANDLED',
  handleRemark: '',
});

function asDiffRow(row: unknown): PayReconcileDiffVO {
  return row as PayReconcileDiffVO;
}

async function loadDiffs(resetPage = false): Promise<void> {
  const batch = props.batch;
  if (!batch) {
    records.value = [];
    total.value = 0;
    return;
  }
  if (resetPage) {
    currentPage.value = 1;
  }
  loading.value = true;
  try {
    const page = await getPayReconcileDiffPage({
      batchId: batch.id,
      diffType: filters.diffType,
      handleStatus: filters.handleStatus,
      payOrderNo: filters.payOrderNo.trim() || undefined,
      current: currentPage.value,
      size: pageSize.value,
    });
    records.value = page.records;
    total.value = page.total;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载对账差异明细失败'));
    }
    records.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function resetFilters(): void {
  filters.diffType = undefined;
  filters.handleStatus = undefined;
  filters.payOrderNo = '';
  void loadDiffs(true);
}

function handleClosed(): void {
  records.value = [];
  total.value = 0;
  currentPage.value = 1;
  filters.diffType = undefined;
  filters.handleStatus = undefined;
  filters.payOrderNo = '';
  handleDialogVisible.value = false;
  activeDiff.value = null;
  handleError.value = '';
}

async function handleSyncFix(row: PayReconcileDiffVO): Promise<void> {
  if (!canOperate.value || !canSyncFixReconcileDiff(row) || syncingDiffId.value) {
    return;
  }
  syncingDiffId.value = row.id;
  try {
    const updated = await syncFixPayReconcileDiff(row.id);
    ElMessage.success(
      `复核完成，当前处置状态：${resolveReconcileHandleStatusMeta(updated.handleStatus).label}`,
    );
    await loadDiffs();
    emit('updated');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '实时复核补账失败'));
    }
  } finally {
    syncingDiffId.value = '';
  }
}

function openHandleDialog(row: PayReconcileDiffVO): void {
  activeDiff.value = row;
  handleForm.handleStatus = 'HANDLED';
  handleForm.handleRemark = '';
  handleError.value = '';
  handleDialogVisible.value = true;
}

async function submitHandleDiff(): Promise<void> {
  const diff = activeDiff.value;
  if (!diff || handleSubmitting.value) {
    return;
  }
  const remark = handleForm.handleRemark.trim();
  if (!remark) {
    handleError.value = '请填写人工核销或忽略备注说明';
    return;
  }

  handleSubmitting.value = true;
  handleError.value = '';
  try {
    await handlePayReconcileDiff(diff.id, {
      handleStatus: handleForm.handleStatus,
      handleRemark: remark,
    });
    ElMessage.success(
      handleForm.handleStatus === 'HANDLED' ? '已标记为人工核销' : '已标记为忽略差异',
    );
    handleDialogVisible.value = false;
    await loadDiffs();
    emit('updated');
  } catch (error) {
    handleError.value = resolveContextualErrorMessage(error, '处置对账差异失败，请重试');
  } finally {
    handleSubmitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.batch?.id] as const,
  ([opened]) => {
    if (opened && props.batch) {
      void loadDiffs(true);
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="对账差异明细"
    size="880px"
    :show-footer="false"
    @closed="handleClosed"
  >
    <div data-testid="pay-reconcile-diff-drawer" class="flex flex-col gap-4">
      <div
        v-if="batch"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3.5 py-2.5 text-xs text-ink-secondary"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono-data font-medium text-ink">{{ batch.batchNo }}</span>
          <el-tag
            size="small"
            :type="resolvePayChannelMeta(batch.channelType).tagType"
            :effect="resolvePayChannelMeta(batch.channelType).effect"
          >
            {{ resolvePayChannelMeta(batch.channelType).label }}
          </el-tag>
          <span class="font-mono-data">{{ batch.merchantCode }}</span>
          <span class="tabular-nums">{{ batch.billDate }}</span>
        </div>
        <div class="tabular-nums flex items-center gap-3">
          <span>总差异 {{ batch.diffCount }} 笔</span>
          <span class="font-medium text-warning">未决 {{ batch.unresolvedDiffCount }} 笔</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-select
          v-model="filters.diffType"
          clearable
          placeholder="差异类型"
          class="w-[140px]"
          @change="loadDiffs(true)"
        >
          <el-option
            v-for="item in RECONCILE_DIFF_TYPE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>

        <el-select
          v-model="filters.handleStatus"
          clearable
          placeholder="处置状态"
          class="w-[140px]"
          @change="loadDiffs(true)"
        >
          <el-option
            v-for="item in RECONCILE_HANDLE_STATUS_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>

        <el-input
          v-model="filters.payOrderNo"
          clearable
          class="font-mono-data w-[200px]"
          placeholder="按平台支付单号筛选"
          @keydown.enter="loadDiffs(true)"
        />

        <el-button native-type="button" type="primary" plain @click="loadDiffs(true)">
          筛选
        </el-button>
        <el-button native-type="button" @click="resetFilters">重置</el-button>
      </div>

      <el-table v-loading="loading" :data="records" border size="small" empty-text="当前批次无差异记录">
        <el-table-column prop="diffType" label="差异类型" width="104" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="resolveReconcileDiffTypeMeta(asDiffRow(row).diffType).tagType"
              :effect="resolveReconcileDiffTypeMeta(asDiffRow(row).diffType).effect"
            >
              {{ resolveReconcileDiffTypeMeta(asDiffRow(row).diffType).label }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column prop="payOrderNo" label="关联单号" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="font-mono-data flex flex-col leading-tight text-xs">
              <span class="text-ink">{{ asDiffRow(row).payOrderNo || '--' }}</span>
              <span v-if="asDiffRow(row).refundNo" class="text-[11px] text-ink-muted">
                退: {{ asDiffRow(row).refundNo }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="渠道 / 本地金额" width="132" align="right">
          <template #default="{ row }">
            <div class="tabular-nums flex flex-col leading-tight text-xs">
              <span>渠: {{ formatMoney(asDiffRow(row).channelAmount) }}</span>
              <span class="text-ink-muted">本: {{ formatMoney(asDiffRow(row).localAmount) }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column label="渠道 / 本地状态" width="124" align="center">
          <template #default="{ row }">
            <div class="flex flex-col leading-tight text-xs">
              <span>{{ asDiffRow(row).channelState || '--' }}</span>
              <span class="text-ink-muted">{{ asDiffRow(row).localState || '--' }}</span>
            </div>
          </template>
        </el-table-column>

        <el-table-column prop="handleStatus" label="处置状态" width="102" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="resolveReconcileHandleStatusMeta(asDiffRow(row).handleStatus).tagType"
              :effect="resolveReconcileHandleStatusMeta(asDiffRow(row).handleStatus).effect"
            >
              {{ resolveReconcileHandleStatusMeta(asDiffRow(row).handleStatus).label }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column prop="handleRemark" label="备注说明" min-width="128" show-overflow-tooltip>
          <template #default="{ row }">
            {{ asDiffRow(row).handleRemark || '--' }}
          </template>
        </el-table-column>

        <el-table-column v-if="canOperate" label="操作" width="150" fixed="right" align="center">
          <template #default="{ row }">
            <div class="ext-pay-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
              <el-button
                v-if="canSyncFixReconcileDiff(asDiffRow(row))"
                :data-testid="`pay-reconcile-diff-sync-fix-btn-${asDiffRow(row).id}`"
                native-type="button"
                type="success"
                link
                size="small"
                :loading="syncingDiffId === asDiffRow(row).id"
                @click="handleSyncFix(asDiffRow(row))"
              >
                实时补账
              </el-button>
              <el-button
                v-if="asDiffRow(row).handleStatus === 'PENDING'"
                :data-testid="`pay-reconcile-diff-handle-btn-${asDiffRow(row).id}`"
                native-type="button"
                type="primary"
                link
                size="small"
                @click="openHandleDialog(asDiffRow(row))"
              >
                核销处置
              </el-button>
              <span v-if="asDiffRow(row).handleStatus !== 'PENDING'" class="text-xs text-ink-muted">
                已闭环
              </span>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="total > 0" class="flex justify-end">
        <el-pagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50]"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @current-change="loadDiffs(false)"
          @size-change="loadDiffs(true)"
        />
      </div>
    </div>

    <el-dialog
      v-model="handleDialogVisible"
      title="人工核销对账差异"
      width="520px"
      append-to-body
      :close-on-click-modal="false"
    >
      <div class="flex flex-col gap-3">
        <FormErrorBanner :message="handleError" />

        <el-form label-width="96px">
          <el-form-item label="关联单号">
            <span class="font-mono-data text-xs text-ink">
              {{ activeDiff?.payOrderNo || activeDiff?.refundNo || '--' }}
            </span>
          </el-form-item>

          <el-form-item label="处置结论">
            <el-radio-group
              v-model="handleForm.handleStatus"
              class="flex flex-nowrap whitespace-nowrap"
            >
              <el-radio-button value="HANDLED">已处理 (HANDLED)</el-radio-button>
              <el-radio-button value="IGNORED">忽略差异 (IGNORED)</el-radio-button>
            </el-radio-group>
          </el-form-item>

          <el-form-item label="处置备注" required>
            <el-input
              v-model="handleForm.handleRemark"
              data-testid="pay-reconcile-diff-handle-remark-input"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="必填：记录财务核对依据或忽略原因"
            />
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button native-type="button" @click="handleDialogVisible = false">取消</el-button>
        <el-button
          data-testid="pay-reconcile-diff-handle-confirm-btn"
          native-type="button"
          type="primary"
          :loading="handleSubmitting"
          @click="submitHandleDiff"
        >
          确认提交核销
        </el-button>
      </template>
    </el-dialog>
  </AtengDrawer>
</template>

<style scoped>
.ext-pay-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
