<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInputNumber,
  ElMessage,
  ElRadio,
  ElRadioGroup,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import {
  adjustMallSkuStock,
  getMallProductDetail,
  type MallProductDetailVO,
  type MallSkuVO,
  type MallStockAdjustMode,
} from '../api/mall';
import { MALL_STOCK_ADJUST_MODE_OPTIONS, formatMallAmount } from '../mallHelper';

/**
 * 后台商品 SKU 快捷调库存弹窗（680px）：
 * 展示商品全量规格实时库存与净销量，支持 SET 覆盖、INCREASE 增加与 DECREASE 扣减原子更新。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'MallSkuStockDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标商品 SPU 主键。 */
  productId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'adjusted'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const product = ref<MallProductDetailVO | null>(null);
const selectedSkuId = ref<string>('');
const submitting = ref<boolean>(false);

const form = reactive<{
  mode: MallStockAdjustMode;
  quantity: number;
}>({
  mode: 'INCREASE',
  quantity: 1,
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

const selectedSku = computed<MallSkuVO | undefined>(() =>
  product.value?.skus.find(item => item.id === selectedSkuId.value),
);

const activeModeHint = computed<string>(
  () => MALL_STOCK_ADJUST_MODE_OPTIONS.find(item => item.value === form.mode)?.hint ?? '',
);

const expectedStock = computed<number | null>(() => {
  if (!selectedSku.value) {
    return null;
  }
  const current = selectedSku.value.stock;
  const qty = Math.trunc(Number(form.quantity ?? 0));
  if (form.mode === 'SET') {
    return qty;
  }
  if (form.mode === 'INCREASE') {
    return current + qty;
  }
  return current - qty;
});

function asSkuRow(row: unknown): MallSkuVO {
  return row as MallSkuVO;
}

async function loadProduct(): Promise<void> {
  const targetId = props.productId?.trim();
  if (!targetId) {
    product.value = null;
    selectedSkuId.value = '';
    return;
  }
  await runDetailLoad({
    loader: () => getMallProductDetail(targetId),
    onLoaded: data => {
      product.value = data;
      if (!data.skus.some(item => item.id === selectedSkuId.value)) {
        selectedSkuId.value = data.skus[0]?.id ?? '';
      }
    },
    errorFallback: '加载商品规格库存失败，请关闭后重试',
  });
}

function handleClosed(): void {
  resetDialogState();
  product.value = null;
  selectedSkuId.value = '';
  submitting.value = false;
  form.mode = 'INCREASE';
  form.quantity = 1;
}

async function handleSubmit(): Promise<void> {
  if (!product.value || !selectedSku.value || submitting.value) {
    return;
  }
  const qty = Math.trunc(Number(form.quantity ?? 0));
  if (form.mode === 'SET' && qty < 0) {
    submitError.value = '覆盖库存数量不能小于 0';
    return;
  }
  if (form.mode !== 'SET' && qty <= 0) {
    submitError.value = '增减库存数量必须大于 0';
    return;
  }
  if (form.mode === 'DECREASE' && qty > selectedSku.value.stock) {
    submitError.value = '扣减数量不能超过当前可售库存';
    return;
  }

  submitting.value = true;
  submitError.value = '';
  try {
    const updated = await adjustMallSkuStock(product.value.id, selectedSku.value.id, {
      mode: form.mode,
      quantity: qty,
    });
    const idx = product.value.skus.findIndex(item => item.id === updated.id);
    if (idx >= 0) {
      product.value.skus[idx] = updated;
    }
    ElMessage.success(`已调整规格【${updated.specLabel}】库存为 ${updated.stock}`);
    emit('adjusted');
  } catch (error) {
    recordSubmitError(error, '调整规格库存失败，请检查数量后重试');
  } finally {
    submitting.value = false;
  }
}

watch(
  () => [props.modelValue, props.productId] as const,
  ([opened]) => {
    if (opened) {
      void loadProduct();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="product ? `快捷调库存 · ${product.spuName}` : '快捷调库存'"
    width="680px"
    @closed="handleClosed"
  >
    <div data-testid="mall-sku-stock-dialog" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="mall-sku-stock-error" />

      <el-skeleton v-if="detailLoading || (!detailReady && !detailLoadFailed)" :rows="6" animated />

      <template v-else-if="product">
        <el-table
          :data="product.skus"
          border
          size="small"
          row-key="id"
          empty-text="暂无规格 SKU"
          highlight-current-row
          @row-click="row => (selectedSkuId = asSkuRow(row).id)"
        >
          <el-table-column label="选择" width="60" align="center">
            <template #default="{ row }">
              <el-radio
                v-model="selectedSkuId"
                :value="asSkuRow(row).id"
                :aria-label="`选择规格 ${asSkuRow(row).specLabel}`"
              >
                <span class="sr-only">选择</span>
              </el-radio>
            </template>
          </el-table-column>
          <el-table-column prop="specLabel" label="规格名称" min-width="140" show-overflow-tooltip />
          <el-table-column prop="skuCode" label="SKU 编码" width="150" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="font-mono-data text-xs">{{ asSkuRow(row).skuCode }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="price" label="售价" width="96" align="right">
            <template #default="{ row }">
              <span class="tabular-nums text-xs">{{ formatMallAmount(asSkuRow(row).price) }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="stock" label="当前库存" width="88" align="right">
            <template #default="{ row }">
              <span class="tabular-nums font-medium text-ink">{{ asSkuRow(row).stock }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="soldCount" label="净销量" width="76" align="right">
            <template #default="{ row }">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ asSkuRow(row).soldCount }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="status" label="状态" width="72" align="center">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="asSkuRow(row).status === 0 ? 'success' : 'info'"
                effect="plain"
              >
                {{ asSkuRow(row).status === 0 ? '启用' : '停用' }}
              </el-tag>
            </template>
          </el-table-column>
        </el-table>

        <el-form
          v-if="selectedSku"
          label-width="100px"
          class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4"
        >
          <el-form-item label="目标规格">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-medium text-ink">{{ selectedSku.specLabel }}</span>
              <span class="font-mono-data text-xs text-ink-muted">
                当前库存：{{ selectedSku.stock }}
              </span>
            </div>
          </el-form-item>

          <el-form-item label="调整模式">
            <div class="flex flex-col gap-1">
              <el-radio-group v-model="form.mode" data-testid="mall-stock-mode-group">
                <el-radio
                  v-for="item in MALL_STOCK_ADJUST_MODE_OPTIONS"
                  :key="item.value"
                  :value="item.value"
                >
                  {{ item.label }}
                </el-radio>
              </el-radio-group>
              <span class="text-xs text-ink-muted">{{ activeModeHint }}</span>
            </div>
          </el-form-item>

          <el-form-item label="调整数量">
            <div class="flex flex-wrap items-center gap-3">
              <el-input-number
                v-model="form.quantity"
                data-testid="mall-stock-quantity-input"
                :min="form.mode === 'SET' ? 0 : 1"
                :max="999999"
                :precision="0"
                controls-position="right"
              />
              <span
                v-if="expectedStock !== null"
                class="tabular-nums text-xs"
                :class="expectedStock < 0 ? 'text-[var(--el-color-danger)]' : 'text-ink-secondary'"
              >
                调整后预计库存：<strong>{{ expectedStock }}</strong>
              </span>
            </div>
          </el-form-item>

        </el-form>
      </template>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <el-button native-type="button" @click="visible = false">关闭</el-button>
        <el-button
          v-if="product && selectedSku"
          data-testid="mall-stock-submit-btn"
          native-type="button"
          type="primary"
          :loading="submitting"
          @click="handleSubmit"
        >
          确认调整库存
        </el-button>
      </div>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
