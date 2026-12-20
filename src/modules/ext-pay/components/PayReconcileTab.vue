<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  ElButton,
  ElCheckbox,
  ElDatePicker,
  ElDialog,
  ElForm,
  ElFormItem,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
  ElUpload,
  type UploadFile,
} from 'element-plus';
import { UploadFilled } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getPayMerchantPage,
  getPayReconcileBatchPage,
  triggerPayReconcile,
  uploadPayReconcileBill,
  type PayChannelType,
  type PayMerchantOptionVO,
  type PayReconcileBatchPageQuery,
  type PayReconcileBatchVO,
  type PayReconcileBillType,
} from '../api/pay';
import {
  PAY_CHANNEL_OPTIONS,
  PAY_PERMS,
  RECONCILE_BATCH_STATUS_OPTIONS,
  RECONCILE_BILL_TYPE_OPTIONS,
  RECONCILE_SOURCE_MODE_OPTIONS,
  formatFileSize,
  formatMoney,
  getYesterdayDateString,
  resolvePayChannelMeta,
  resolveReconcileBatchStatusMeta,
  resolveReconcileSourceLabel,
  validateReconcileUploadFile,
} from '../payHelper';
import PayReconcileDiffDrawer from './PayReconcileDiffDrawer.vue';

/**
 * 日终对账与差异处置页签（Tab 5）：
 * 展示不可变对账批次列表（含来源模式、isLatest 徽标与双边汇总），
 * 支持「触发对账」与「上传对账单文件」（限制 CSV/ZIP/GZIP <= 20MB）弹窗，
 * 并联动差异明细抽屉执行实时复核补账与必填备注人工核销。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayReconcileTab' });

const props = defineProps<{
  /** 当前租户启用态商户下拉选项。 */
  merchantOptions: readonly PayMerchantOptionVO[];
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

interface ReconcileMerchantChoice {
  id: string;
  merchantCode: string;
  merchantName: string;
  channelType: PayChannelType;
  enabled: boolean;
}

const STORAGE_KEY = 'ext:table:ext-pay-reconcile-batches';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'billType', 'errorMessage', 'finishTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<PayReconcileBatchVO>>();
const diffDrawerVisible = ref<boolean>(false);
const activeBatch = ref<PayReconcileBatchVO | null>(null);

const allMerchantChoices = ref<ReconcileMerchantChoice[]>([]);
const canQueryMerchant = computed<boolean>(() =>
  authStore.hasPermission(PAY_PERMS.MERCHANT_QUERY),
);

const effectiveMerchantChoices = computed<ReconcileMerchantChoice[]>(() => {
  if (allMerchantChoices.value.length > 0) {
    return allMerchantChoices.value;
  }
  return props.merchantOptions.map(item => ({
    id: item.id,
    merchantCode: item.merchantCode,
    merchantName: item.merchantName,
    channelType: item.channelType,
    enabled: true,
  }));
});

const triggerDialogVisible = ref<boolean>(false);
const triggerSubmitting = ref<boolean>(false);
const triggerError = ref<string>('');
const triggerForm = reactive<{
  merchantId: string;
  billDate: string;
  billType: PayReconcileBillType;
  injectChannelOnly: boolean;
  injectDropLocal: boolean;
  injectAmountMismatch: boolean;
  injectStatusMismatch: boolean;
  injectRefundMismatch: boolean;
}>({
  merchantId: '',
  billDate: getYesterdayDateString(),
  billType: 'ALL',
  injectChannelOnly: false,
  injectDropLocal: false,
  injectAmountMismatch: false,
  injectStatusMismatch: false,
  injectRefundMismatch: false,
});

const uploadDialogVisible = ref<boolean>(false);
const uploadSubmitting = ref<boolean>(false);
const uploadError = ref<string>('');
const uploadFile = ref<File | null>(null);
const uploadForm = reactive<{
  merchantId: string;
  billDate: string;
  billType: PayReconcileBillType;
}>({
  merchantId: '',
  billDate: getYesterdayDateString(),
  billType: 'ALL',
});

const triggerMerchant = computed<ReconcileMerchantChoice | undefined>(() =>
  effectiveMerchantChoices.value.find(item => item.id === triggerForm.merchantId),
);

const pagination = usePagination<PayReconcileBatchVO, PayReconcileBatchPageQuery>(
  params => getPayReconcileBatchPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      merchantId: undefined,
      channelType: undefined,
      billDate: undefined,
      sourceMode: undefined,
      status: undefined,
    },
  },
);

function asBatchRow(row: unknown): PayReconcileBatchVO {
  return row as PayReconcileBatchVO;
}

async function ensureAllMerchantChoices(): Promise<void> {
  if (!canQueryMerchant.value) {
    return;
  }
  try {
    const page = await getPayMerchantPage({ current: 1, size: 100 });
    allMerchantChoices.value = page.records.map(item => ({
      id: item.id,
      merchantCode: item.merchantCode,
      merchantName: item.merchantName,
      channelType: item.channelType,
      enabled: item.enabled,
    }));
  } catch {
    // 降级复用父组件传入的启用商户选项
  }
}

async function openTriggerDialog(): Promise<void> {
  await ensureAllMerchantChoices();
  triggerError.value = '';
  triggerForm.merchantId = effectiveMerchantChoices.value[0]?.id ?? '';
  triggerForm.billDate = getYesterdayDateString();
  triggerForm.billType = 'ALL';
  triggerForm.injectChannelOnly = false;
  triggerForm.injectDropLocal = false;
  triggerForm.injectAmountMismatch = false;
  triggerForm.injectStatusMismatch = false;
  triggerForm.injectRefundMismatch = false;
  triggerDialogVisible.value = true;
}

async function handleSubmitTrigger(): Promise<void> {
  if (triggerSubmitting.value) {
    return;
  }
  triggerError.value = '';
  if (!triggerForm.merchantId) {
    triggerError.value = '请选择对账商户';
    return;
  }
  if (!triggerForm.billDate) {
    triggerError.value = '请选择对账日期';
    return;
  }

  triggerSubmitting.value = true;
  try {
    const isMock = triggerMerchant.value?.channelType === 'MOCK';
    const created = await triggerPayReconcile({
      merchantId: triggerForm.merchantId,
      billDate: triggerForm.billDate,
      billType: triggerForm.billType,
      ...(isMock
        ? {
            injectChannelOnly: triggerForm.injectChannelOnly,
            injectDropLocal: triggerForm.injectDropLocal,
            injectAmountMismatch: triggerForm.injectAmountMismatch,
            injectStatusMismatch: triggerForm.injectStatusMismatch,
            injectRefundMismatch: triggerForm.injectRefundMismatch,
          }
        : {}),
    });
    ElMessage.success(`已生成对账批次 ${created.batchNo}`);
    triggerDialogVisible.value = false;
    await pagination.refresh();
  } catch (error) {
    triggerError.value = resolveContextualErrorMessage(error, '触发日终对账失败，请重试');
  } finally {
    triggerSubmitting.value = false;
  }
}

async function openUploadDialog(): Promise<void> {
  await ensureAllMerchantChoices();
  uploadError.value = '';
  uploadFile.value = null;
  uploadForm.merchantId = effectiveMerchantChoices.value[0]?.id ?? '';
  uploadForm.billDate = getYesterdayDateString();
  uploadForm.billType = 'ALL';
  uploadDialogVisible.value = true;
}

function handleFileChange(rawUpload: UploadFile): void {
  uploadError.value = '';
  const raw = rawUpload.raw ?? null;
  if (!raw) {
    uploadFile.value = null;
    return;
  }
  const errorMessage = validateReconcileUploadFile(raw);
  if (errorMessage) {
    uploadFile.value = null;
    uploadError.value = errorMessage;
    return;
  }
  uploadFile.value = raw;
}

function handleFileRemove(): void {
  uploadFile.value = null;
}

async function handleSubmitUpload(): Promise<void> {
  if (uploadSubmitting.value) {
    return;
  }
  uploadError.value = '';
  if (!uploadForm.merchantId) {
    uploadError.value = '请选择对账商户';
    return;
  }
  if (!uploadForm.billDate) {
    uploadError.value = '请选择对账日期';
    return;
  }
  const fileError = validateReconcileUploadFile(uploadFile.value);
  if (fileError || !uploadFile.value) {
    uploadError.value = fileError || '请选择对账单文件';
    return;
  }

  uploadSubmitting.value = true;
  try {
    const created = await uploadPayReconcileBill({
      merchantId: uploadForm.merchantId,
      billDate: uploadForm.billDate,
      billType: uploadForm.billType,
      file: uploadFile.value,
    });
    ElMessage.success(`离线账单核对完成，批次号：${created.batchNo}`);
    uploadDialogVisible.value = false;
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      uploadError.value = resolveContextualErrorMessage(error, '上传并解析离线对账单失败');
    } else {
      uploadError.value = resolveContextualErrorMessage(error, '上传离线对账单未通过');
    }
  } finally {
    uploadSubmitting.value = false;
  }
}

function openDiffDrawer(row: PayReconcileBatchVO): void {
  activeBatch.value = row;
  diffDrawerVisible.value = true;
}

async function handleDiffUpdated(): Promise<void> {
  await pagination.refresh();
  const refreshed = pagination.data.value?.records.find(item => item.id === activeBatch.value?.id);
  if (refreshed) {
    activeBatch.value = { ...refreshed };
  }
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="pay-reconcile-batch-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无日终对账批次记录"
      search-empty-description="未检索到匹配的对账批次"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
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

          <el-form-item label="账单日期" prop="billDate">
            <el-date-picker
              v-model="pagination.query.billDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              class="w-full"
            />
          </el-form-item>

          <el-form-item label="账单来源" prop="sourceMode">
            <el-select v-model="pagination.query.sourceMode" clearable placeholder="全部来源">
              <el-option
                v-for="item in RECONCILE_SOURCE_MODE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="批次状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in RECONCILE_BATCH_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <div class="flex flex-wrap items-center gap-2">
          <el-button
            v-permission="PAY_PERMS.RECONCILE_OPERATE"
            data-testid="pay-reconcile-trigger-btn"
            native-type="button"
            type="primary"
            @click="openTriggerDialog"
          >
            触发对账
          </el-button>
          <el-button
            v-permission="PAY_PERMS.RECONCILE_OPERATE"
            data-testid="pay-reconcile-upload-btn"
            native-type="button"
            plain
            :icon="UploadFilled"
            @click="openUploadDialog"
          >
            上传对账单文件
          </el-button>
        </div>
      </template>

      <el-table-column prop="id" label="批次 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asBatchRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="batchNo" label="批次号" min-width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="font-mono-data truncate text-xs font-medium text-ink">
              {{ asBatchRow(row).batchNo }}
            </span>
            <el-tag
              v-if="asBatchRow(row).latest"
              size="small"
              type="primary"
              effect="light"
              class="shrink-0"
            >
              最新
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="billDate" label="账单日期" width="104" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink">{{ asBatchRow(row).billDate }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="merchantCode" label="商户 / 渠道" min-width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col gap-0.5 leading-tight">
            <span class="font-mono-data text-xs text-ink">{{ asBatchRow(row).merchantCode }}</span>
            <el-tag
              size="small"
              :type="resolvePayChannelMeta(asBatchRow(row).channelType).tagType"
              :effect="resolvePayChannelMeta(asBatchRow(row).channelType).effect"
              class="w-fit"
            >
              {{ resolvePayChannelMeta(asBatchRow(row).channelType).label }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="billType" label="账单类型" width="90" align="center">
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asBatchRow(row).billType }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="sourceMode" label="来源模式" width="104" align="center">
        <template #default="{ row }">
          <span class="text-xs text-ink-regular">
            {{ resolveReconcileSourceLabel(asBatchRow(row).sourceMode) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="channelSummary" label="渠道笔数 / 金额" width="144" align="right">
        <template #default="{ row }">
          <div class="tabular-nums flex flex-col leading-tight text-xs">
            <span class="text-ink">{{ asBatchRow(row).channelTotalCount }} 笔</span>
            <span class="text-[11px] text-ink-muted">
              收 {{ formatMoney(asBatchRow(row).channelTotalAmount, '') }} / 退
              {{ formatMoney(asBatchRow(row).channelRefundAmount, '') }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="localSummary" label="本地笔数 / 金额" width="144" align="right">
        <template #default="{ row }">
          <div class="tabular-nums flex flex-col leading-tight text-xs">
            <span class="text-ink">{{ asBatchRow(row).localTotalCount }} 笔</span>
            <span class="text-[11px] text-ink-muted">
              收 {{ formatMoney(asBatchRow(row).localTotalAmount, '') }} / 退
              {{ formatMoney(asBatchRow(row).localRefundAmount, '') }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="diffCount" label="差异 / 未决" width="108" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">
            <span>{{ asBatchRow(row).diffCount }}</span>
            <span class="text-ink-muted"> / </span>
            <span
              :class="
                asBatchRow(row).unresolvedDiffCount > 0
                  ? 'font-semibold text-warning'
                  : 'text-ink-secondary'
              "
            >
              {{ asBatchRow(row).unresolvedDiffCount }}
            </span>
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="批次状态"
        width="96"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveReconcileBatchStatusMeta(asBatchRow(row).status).tagType"
            :effect="resolveReconcileBatchStatusMeta(asBatchRow(row).status).effect"
          >
            {{ resolveReconcileBatchStatusMeta(asBatchRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="errorMessage" label="失败摘要" min-width="160" show-overflow-tooltip />

      <el-table-column prop="finishTime" label="完成时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asBatchRow(row).finishTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="100" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            native-type="button"
            type="primary"
            link
            size="small"
            @click="openDiffDrawer(asBatchRow(row))"
          >
            查看差异
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <!-- 手动触发对账弹窗 -->
    <el-dialog
      v-model="triggerDialogVisible"
      title="触发日终对账"
      width="480px"
      :close-on-click-modal="false"
    >
      <div data-testid="pay-reconcile-trigger-dialog" class="flex flex-col gap-3">
        <FormErrorBanner :message="triggerError" />

        <el-form label-width="96px">
          <el-form-item label="目标商户" required>
            <el-select v-model="triggerForm.merchantId" class="w-full" placeholder="请选择商户">
              <el-option
                v-for="item in effectiveMerchantChoices"
                :key="item.id"
                :label="`${item.merchantName} (${item.merchantCode})${item.enabled ? '' : ' [已停用]'}`"
                :value="item.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="对账日期" required>
            <el-date-picker
              v-model="triggerForm.billDate"
              type="date"
              value-format="YYYY-MM-DD"
              class="w-full"
              placeholder="选择账单日期"
            />
          </el-form-item>

          <el-form-item label="账单类型">
            <el-select v-model="triggerForm.billType" class="w-full">
              <el-option
                v-for="item in RECONCILE_BILL_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item v-if="triggerMerchant?.channelType === 'MOCK'" label="差异演练">
            <div class="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <el-checkbox v-model="triggerForm.injectChannelOnly">注入渠道单边</el-checkbox>
              <el-checkbox v-model="triggerForm.injectDropLocal">注入本地单边</el-checkbox>
              <el-checkbox v-model="triggerForm.injectAmountMismatch">注入金额不符</el-checkbox>
              <el-checkbox v-model="triggerForm.injectStatusMismatch">注入状态不符</el-checkbox>
              <el-checkbox v-model="triggerForm.injectRefundMismatch">注入退款不符</el-checkbox>
            </div>
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button native-type="button" @click="triggerDialogVisible = false">取消</el-button>
        <el-button
          data-testid="pay-reconcile-trigger-submit-btn"
          native-type="button"
          type="primary"
          :loading="triggerSubmitting"
          @click="handleSubmitTrigger"
        >
          立即执行对账
        </el-button>
      </template>
    </el-dialog>

    <!-- 上传离线对账单文件弹窗 -->
    <el-dialog
      v-model="uploadDialogVisible"
      title="上传离线对账单文件"
      width="500px"
      :close-on-click-modal="false"
    >
      <div data-testid="pay-reconcile-upload-dialog" class="flex flex-col gap-3">
        <FormErrorBanner :message="uploadError" test-id="pay-reconcile-upload-error" />

        <el-form label-width="96px">
          <el-form-item label="目标商户" required>
            <el-select v-model="uploadForm.merchantId" class="w-full" placeholder="请选择商户">
              <el-option
                v-for="item in effectiveMerchantChoices"
                :key="item.id"
                :label="`${item.merchantName} (${item.merchantCode})${item.enabled ? '' : ' [已停用]'}`"
                :value="item.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="对账日期" required>
            <el-date-picker
              v-model="uploadForm.billDate"
              type="date"
              value-format="YYYY-MM-DD"
              class="w-full"
              placeholder="选择账单日期"
            />
          </el-form-item>

          <el-form-item label="账单类型">
            <el-select v-model="uploadForm.billType" class="w-full">
              <el-option
                v-for="item in RECONCILE_BILL_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="账单文件" required>
            <div class="flex w-full flex-col gap-1.5">
              <el-upload
                :auto-upload="false"
                :limit="1"
                accept=".csv,.zip,.gz,.gzip"
                :on-change="handleFileChange"
                :on-remove="handleFileRemove"
              >
                <el-button native-type="button" plain>选择本地对账单文件</el-button>
                <template #tip>
                  <div class="mt-1 text-xs text-ink-muted">
                    仅支持 .csv、.zip、.gz、.gzip 格式，单文件大小不超过 20MB。
                  </div>
                </template>
              </el-upload>
              <div v-if="uploadFile" class="text-xs text-ink-secondary">
                已选择：{{ uploadFile.name }}（{{ formatFileSize(uploadFile.size) }}）
              </div>
            </div>
          </el-form-item>
        </el-form>
      </div>

      <template #footer>
        <el-button native-type="button" @click="uploadDialogVisible = false">取消</el-button>
        <el-button
          data-testid="pay-reconcile-upload-submit-btn"
          native-type="button"
          type="primary"
          :loading="uploadSubmitting"
          :disabled="!uploadFile"
          @click="handleSubmitUpload"
        >
          上传并执行核对
        </el-button>
      </template>
    </el-dialog>

    <PayReconcileDiffDrawer
      v-model="diffDrawerVisible"
      :batch="activeBatch"
      @updated="handleDiffUpdated"
    />
  </div>
</template>

<style scoped></style>
