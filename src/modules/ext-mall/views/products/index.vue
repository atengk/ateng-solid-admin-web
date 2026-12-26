<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElImage,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import { AtengQueryForm, AtengTable, type AtengTableInstance } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteMallProduct,
  getMallCategoryTree,
  getMallProductPage,
  updateMallProductStatus,
  type MallProductPageItemVO,
  type MallProductPageQuery,
  type MallSaleStatus,
} from '../../api/mall';
import MallProductFormDrawer from '../../components/MallProductFormDrawer.vue';
import MallSkuStockDialog from '../../components/MallSkuStockDialog.vue';
import {
  MALL_PERMS,
  MALL_RECOMMEND_OPTIONS,
  MALL_SALE_STATUS_OPTIONS,
  PRODUCT_DELETE_BLOCKED_ALERT,
  PRODUCT_ON_SALE_INVALID_ALERT,
  flattenCategoryOptions,
  formatMallPriceRange,
  isProductDeleteBlockedError,
  isProductOnSaleInvalidError,
  type MallFlatCategoryOption,
} from '../../mallHelper';

/**
 * 后台商品 SPU 与 SKU 运营管理页（ext/mall/products/index · 菜单 67300）：
 * 配全宽单表单聚合抽屉（笛卡尔规格表 + 纯结构化图文块）、快捷上下架开关（128012）、
 * 快捷调库存弹窗与 128011 在途禁删防护。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'ExtMallProducts' });

const STORAGE_KEY = 'ext:table:ext-mall-products';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'spuCode', 'createTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 4, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('mall') && authStore.hasPermission(MALL_PERMS.PRODUCT_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.PRODUCT_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.PRODUCT_UPDATE));
const canDelete = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.PRODUCT_DELETE));
const canSwitchStatus = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.PRODUCT_STATUS));
const canAdjustStock = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.PRODUCT_STOCK));
const hasRowActions = computed<boolean>(
  () => canUpdate.value || canAdjustStock.value || canDelete.value,
);

const tableRef = ref<AtengTableInstance<MallProductPageItemVO>>();
const categoryOptions = ref<MallFlatCategoryOption[]>([]);
const statusUpdatingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeProductId = ref<string | undefined>(undefined);

const stockDialogVisible = ref<boolean>(false);
const stockProductId = ref<string | undefined>(undefined);

const pagination = usePagination<MallProductPageItemVO, MallProductPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MallProductPageItemVO>([], 0));
    }
    return getMallProductPage({
      ...rawParams,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      keyword: undefined,
      categoryId: undefined,
      saleStatus: undefined,
      isRecommended: undefined,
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
    void loadCategories().then(() => pagination.refresh());
  }
});

function asProductRow(row: unknown): MallProductPageItemVO {
  return row as MallProductPageItemVO;
}

async function loadCategories(): Promise<void> {
  if (!extensionReady.value) {
    return;
  }
  try {
    const tree = await getMallCategoryTree();
    categoryOptions.value = flattenCategoryOptions(tree);
  } catch {
    categoryOptions.value = [];
  }
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeProductId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: MallProductPageItemVO): void {
  drawerMode.value = 'edit';
  activeProductId.value = row.id;
  drawerVisible.value = true;
}

function openStockDialog(row: MallProductPageItemVO): void {
  stockProductId.value = row.id;
  stockDialogVisible.value = true;
}

async function handleToggleSaleStatus(
  row: MallProductPageItemVO,
  nextOnSale: boolean,
): Promise<void> {
  if (!canSwitchStatus.value || statusUpdatingId.value === row.id) {
    return;
  }
  const nextStatus: MallSaleStatus = nextOnSale ? 'ON_SALE' : 'OFF_SALE';
  if (row.saleStatus === nextStatus) {
    return;
  }
  statusUpdatingId.value = row.id;
  try {
    await updateMallProductStatus(row.id, nextStatus);
    row.saleStatus = nextStatus;
    ElMessage.success(
      nextStatus === 'ON_SALE' ? `商品【${row.spuName}】已上架` : `商品【${row.spuName}】已下架`,
    );
    await pagination.refresh();
  } catch (error) {
    if (isProductOnSaleInvalidError(error)) {
      await ElMessageBox.alert(PRODUCT_ON_SALE_INVALID_ALERT, '商品暂不满足上架条件', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换商品上下架状态失败'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDelete(row: MallProductPageItemVO): Promise<void> {
  if (!canDelete.value) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认删除商品【${row.spuName}】吗？上架中或存在在途订单/售后的商品将禁止删除。`,
      '删除商品确认',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }
  try {
    await deleteMallProduct(row.id);
    ElMessage.success(`已删除商品【${row.spuName}】`);
    await pagination.refresh();
  } catch (error) {
    if (isProductDeleteBlockedError(error)) {
      await ElMessageBox.alert(PRODUCT_DELETE_BLOCKED_ALERT, '禁止删除商品', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除商品失败，请稍后重试'));
    }
  }
}

onMounted(() => {
  void loadCategories();
});
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-mall-products-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="mall-products-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无商城商品"
      search-empty-description="未检索到匹配的商品"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="关键词" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              clearable
              placeholder="商品名称或 SPU 编码"
            />
          </el-form-item>

          <el-form-item label="商品分类" prop="categoryId">
            <el-select v-model="pagination.query.categoryId" clearable filterable placeholder="全部分类">
              <el-option
                v-for="opt in categoryOptions"
                :key="opt.id"
                :label="opt.label"
                :value="opt.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="上架状态" prop="saleStatus">
            <el-select v-model="pagination.query.saleStatus" clearable placeholder="全部状态">
              <el-option
                v-for="item in MALL_SALE_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="推荐标记" prop="isRecommended">
            <el-select v-model="pagination.query.isRecommended" clearable placeholder="全部商品">
              <el-option
                v-for="item in MALL_RECOMMEND_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canCreate"
          data-testid="mall-product-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增商品
        </el-button>
      </template>

      <el-table-column prop="id" label="商品 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asProductRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="spuCode" label="商品编码" width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asProductRow(row).spuCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="spuName" label="商品" min-width="210" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-2">
            <el-image
              v-if="asProductRow(row).coverUrl"
              :src="asProductRow(row).coverUrl"
              fit="cover"
              :alt="asProductRow(row).spuName"
              class="h-10 w-10 shrink-0 rounded-[var(--solid-radius-sm)] border border-border"
            />
            <div class="flex min-w-0 flex-col">
              <span class="truncate font-medium text-ink">{{ asProductRow(row).spuName }}</span>
              <span
                v-if="asProductRow(row).subtitle"
                class="truncate text-xs text-ink-muted"
              >
                {{ asProductRow(row).subtitle }}
              </span>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="categoryName" label="所属分类" width="124" show-overflow-tooltip />

      <el-table-column prop="specMode" label="规格" width="88" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asProductRow(row).specMode === 'MULTI' ? 'primary' : 'info'"
            effect="plain"
          >
            {{ asProductRow(row).specMode === 'MULTI' ? '多规格' : '单规格' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="minPrice" label="售价区间" width="128" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs font-medium text-ink">
            {{ formatMallPriceRange(asProductRow(row).minPrice, asProductRow(row).maxPrice) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="totalStock" label="总库存" width="80" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asProductRow(row).totalStock }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="salesCount" label="净销量" width="76" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asProductRow(row).salesCount }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="isRecommended" label="推荐" width="82" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asProductRow(row).isRecommended === 1 ? 'success' : 'info'"
            effect="plain"
          >
            {{ asProductRow(row).isRecommended === 1 ? '推荐' : '常规' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="saleStatus" label="上架" width="96" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="asProductRow(row).saleStatus === 'ON_SALE'"
            :data-testid="`mall-product-status-switch-${asProductRow(row).id}`"
            :aria-label="`切换商品 ${asProductRow(row).spuName} 上下架状态`"
            :loading="statusUpdatingId === asProductRow(row).id"
            :disabled="!canSwitchStatus || statusUpdatingId === asProductRow(row).id"
            inline-prompt
            active-text="上架"
            inactive-text="下架"
            @change="val => handleToggleSaleStatus(asProductRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asProductRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="216"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-mall-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canUpdate"
              :data-testid="`mall-product-edit-btn-${asProductRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asProductRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canAdjustStock"
              :data-testid="`mall-product-stock-btn-${asProductRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="openStockDialog(asProductRow(row))"
            >
              调库存
            </el-button>
            <el-button
              v-if="canDelete"
              :data-testid="`mall-product-delete-btn-${asProductRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asProductRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MallProductFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :product-id="activeProductId"
      @saved="pagination.refresh"
    />

    <MallSkuStockDialog
      v-model="stockDialogVisible"
      :product-id="stockProductId"
      @adjusted="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-mall-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
