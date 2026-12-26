<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, reactive, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElImage,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Expand, Fold, Plus } from '@element-plus/icons-vue';
import { AtengQueryForm, AtengTable } from '@atengk/element-plus';
import {
  QUERY_COLS_TWO_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useTreeTableControls } from '@/composables/useTreeTableControls';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteMallCategory,
  getMallCategoryTree,
  updateMallCategoryStatus,
  type MallBinaryStatus,
  type MallCategoryTreeVO,
} from '../../api/mall';
import MallCategoryFormDrawer from '../../components/MallCategoryFormDrawer.vue';
import {
  CATEGORY_DELETE_BLOCKED_ALERT,
  MALL_BINARY_STATUS_OPTIONS,
  MALL_PERMS,
  MALL_ROOT_CATEGORY_ID,
  isCategoryDeleteBlockedError,
} from '../../mallHelper';

/**
 * 后台两级商品分类树管理页（ext/mall/categories/index · 菜单 67200）：
 * 仅一级分类行渲染「新增子分类」按钮以严格限制两级层级；删除遇 128007 弹窗引导改用停用。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'ExtMallCategories' });

const STORAGE_KEY = 'ext:table:ext-mall-categories';

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('mall') && authStore.hasPermission(MALL_PERMS.CATEGORY_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.CATEGORY_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.CATEGORY_UPDATE));
const canDelete = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.CATEGORY_DELETE));
const hasRowActions = computed<boolean>(
  () => canCreate.value || canUpdate.value || canDelete.value,
);

const query = reactive<{ status?: MallBinaryStatus }>({
  status: undefined,
});

const categoryTree = ref<MallCategoryTreeVO[]>([]);
const fullCategoryTree = ref<MallCategoryTreeVO[]>([]);
const loading = ref<boolean>(false);
const loadError = ref<unknown>(undefined);
const statusUpdatingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeCategory = ref<MallCategoryTreeVO | null>(null);
const initialParentId = ref<string>(MALL_ROOT_CATEGORY_ID);

let hasActivatedOnce = false;
onActivated(() => {
  if (!hasActivatedOnce) {
    hasActivatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void loadCategoryTree();
  }
});

function asCategoryRow(row: unknown): MallCategoryTreeVO {
  return row as MallCategoryTreeVO;
}

const {
  tableRef,
  isAllExpanded,
  applyTreeExpansion,
  toggleExpandAll,
  handleQuerySearch,
  handleQueryReset,
} = useTreeTableControls<MallCategoryTreeVO>({
  treeData: categoryTree,
  onLoad: loadCategoryTree,
  onResetFields: () => {
    query.status = undefined;
  },
});

async function loadCategoryTree(): Promise<void> {
  if (!extensionReady.value || loading.value) {
    return;
  }
  loading.value = true;
  loadError.value = undefined;
  try {
    const isUnfiltered = query.status === undefined;
    const tree = await getMallCategoryTree(query.status);
    categoryTree.value = tree;
    if (isUnfiltered) {
      fullCategoryTree.value = tree;
    }
    await nextTick();
    applyTreeExpansion(!isUnfiltered || isAllExpanded.value);
  } catch (error) {
    loadError.value = error;
    categoryTree.value = [];
  } finally {
    loading.value = false;
  }
}

async function refreshAfterMutation(): Promise<void> {
  if (query.status !== undefined) {
    fullCategoryTree.value = await getMallCategoryTree().catch(() => fullCategoryTree.value);
  }
  await loadCategoryTree();
}

function openCreateDrawer(parentId = MALL_ROOT_CATEGORY_ID): void {
  drawerMode.value = 'create';
  activeCategory.value = null;
  initialParentId.value = parentId;
  drawerVisible.value = true;
}

function openEditDrawer(row: MallCategoryTreeVO): void {
  drawerMode.value = 'edit';
  activeCategory.value = row;
  initialParentId.value = row.parentId;
  drawerVisible.value = true;
}

async function handleToggleStatus(row: MallCategoryTreeVO, nextEnabled: boolean): Promise<void> {
  if (!canUpdate.value || statusUpdatingId.value === row.id) {
    return;
  }
  const nextStatus: MallBinaryStatus = nextEnabled ? 0 : 1;
  if (row.status === nextStatus) {
    return;
  }
  statusUpdatingId.value = row.id;
  try {
    await updateMallCategoryStatus(row.id, nextStatus);
    row.status = nextStatus;
    ElMessage.success(
      nextStatus === 0 ? `已启用分类【${row.categoryName}】` : `已停用分类【${row.categoryName}】`,
    );
    await refreshAfterMutation();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换分类状态失败，请稍后重试'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDelete(row: MallCategoryTreeVO): Promise<void> {
  if (!canDelete.value) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认删除商品分类【${row.categoryName}】吗？若存在子分类或关联商品将禁止删除。`,
      '删除商品分类确认',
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
    await deleteMallCategory(row.id);
    ElMessage.success(`已删除商品分类【${row.categoryName}】`);
    await refreshAfterMutation();
  } catch (error) {
    if (isCategoryDeleteBlockedError(error)) {
      await ElMessageBox.alert(CATEGORY_DELETE_BLOCKED_ALERT, '禁止删除商品分类', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除商品分类失败，请稍后重试'));
    }
  }
}

onMounted(() => {
  if (extensionReady.value) {
    void loadCategoryTree();
  }
});
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-mall-categories-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :data="categoryTree"
      :loading="loading"
      :error="loadError"
      data-testid="mall-categories-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :show-pagination="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      :tree-props="{ children: 'children', hasChildren: 'hasChildren' }"
      :default-expand-all="true"
      empty-description="暂无商品分类"
      search-empty-description="未检索到匹配的商品分类"
      @refresh="loadCategoryTree"
    >
      <template #query>
        <AtengQueryForm
          :model="query"
          :cols="QUERY_COLS_TWO_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @search="handleQuerySearch"
          @reset="handleQueryReset"
        >
          <el-form-item label="状态" prop="status">
            <el-select v-model="query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MALL_BINARY_STATUS_OPTIONS"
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
          data-testid="mall-category-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer(MALL_ROOT_CATEGORY_ID)"
        >
          新增一级分类
        </el-button>
        <el-button
          native-type="button"
          :icon="isAllExpanded ? Fold : Expand"
          @click="toggleExpandAll"
        >
          {{ isAllExpanded ? '折叠全部' : '展开全部' }}
        </el-button>
      </template>

      <el-table-column prop="categoryName" label="分类名称" min-width="240" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="inline-flex items-center gap-1.5">
            <span :class="{ 'font-medium text-ink': asCategoryRow(row).parentId === MALL_ROOT_CATEGORY_ID }">
              {{ asCategoryRow(row).categoryName }}
            </span>
            <el-tag
              v-if="asCategoryRow(row).parentId === MALL_ROOT_CATEGORY_ID"
              size="small"
              type="primary"
              effect="light"
            >
              一级
            </el-tag>
            <el-tag v-else size="small" type="info" effect="plain">二级</el-tag>
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="iconUrl" label="图标" width="80" align="center">
        <template #default="{ row }">
          <el-image
            v-if="asCategoryRow(row).iconUrl"
            :src="asCategoryRow(row).iconUrl || undefined"
            fit="cover"
            :alt="`${asCategoryRow(row).categoryName}图标`"
            class="h-8 w-8 rounded-[var(--solid-radius-sm)] border border-border"
          />
          <span v-else class="text-xs text-ink-muted">--</span>
        </template>
      </el-table-column>

      <el-table-column prop="id" label="分类 ID" width="168" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asCategoryRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="sort" label="排序" width="80" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asCategoryRow(row).sort }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="88" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="asCategoryRow(row).status === 0"
            :data-testid="`mall-category-status-switch-${asCategoryRow(row).id}`"
            :aria-label="`切换分类 ${asCategoryRow(row).categoryName} 状态`"
            :loading="statusUpdatingId === asCategoryRow(row).id"
            :disabled="!canUpdate || statusUpdatingId === asCategoryRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asCategoryRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="220"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-mall-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canCreate && asCategoryRow(row).parentId === MALL_ROOT_CATEGORY_ID"
              :data-testid="`mall-category-add-child-btn-${asCategoryRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openCreateDrawer(asCategoryRow(row).id)"
            >
              新增子分类
            </el-button>
            <el-button
              v-if="canUpdate"
              :data-testid="`mall-category-edit-btn-${asCategoryRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asCategoryRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canDelete"
              :data-testid="`mall-category-delete-btn-${asCategoryRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asCategoryRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MallCategoryFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :category="activeCategory"
      :initial-parent-id="initialParentId"
      :category-tree="fullCategoryTree"
      @saved="refreshAfterMutation"
    />
  </section>
</template>

<style scoped>
.ext-mall-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
