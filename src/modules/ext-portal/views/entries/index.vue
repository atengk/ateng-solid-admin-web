<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElButton,
  ElDatePicker,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTabPane,
  ElTableColumn,
  ElTabs,
  ElTag,
} from 'element-plus';
import { Clock, Delete, Edit, FolderOpened, Plus, View } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
  AtengDialog,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type QueryFormResponsiveCols,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalPreviewToken,
  deletePortalEntries,
  getPortalEntryPage,
  getPortalSite,
  listPortalCategories,
  offlinePortalEntry,
  publishPortalEntry,
  type PortalCategoryType,
  type PortalCategoryVO,
  type PortalEntryAdminVO,
  type PortalEntryPageQuery,
  type PortalGeneralEntryType,
  type PortalPreviewTokenVO,
} from '../../api/portal';
import PortalCategoryManageDrawer from '../../components/PortalCategoryManageDrawer.vue';
import PortalEntryFormDrawer from '../../components/PortalEntryFormDrawer.vue';
import PortalPreviewResultDialog from '../../components/PortalPreviewResultDialog.vue';
import {
  PORTAL_ENTRY_STATUS_OPTIONS,
  PORTAL_ENTRY_TYPE_OPTIONS,
  PORTAL_PERMS,
  flattenCategoryTree,
  resolveEntryStatusMeta,
  resolveEntryTypeMeta,
} from '../../portalHelper';

/**
 * 门户统一内容管理页（ext/portal/entries/index · 菜单 70300）：
 * 顶部 5 业务类型标签页（产品方案/客户案例/新闻资讯/企业公告/品牌单页）+ 分类管理抽屉，
 * 覆盖筛选分页、多语纯 Markdown 编辑、即时/定时发布、下线、单篇草稿预览与批量删除。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalEntries' });

const STORAGE_KEY = 'ext:table:ext-portal-entries';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'slug', 'publishTime'] as const;
const QUERY_COLS: QueryFormResponsiveCols = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 };

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.ENTRY_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.ENTRY_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.ENTRY_UPDATE));
const canPublish = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.ENTRY_PUBLISH));
const canDelete = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.ENTRY_DELETE));
const canManageCategory = computed<boolean>(() =>
  authStore.hasPermission(PORTAL_PERMS.CATEGORY_MANAGE),
);
const canPreview = computed<boolean>(
  () =>
    authStore.hasPermission(PORTAL_PERMS.PREVIEW_CREATE) ||
    authStore.hasPermission(PORTAL_PERMS.ENTRY_UPDATE),
);

const activeEntryType = ref<PortalGeneralEntryType>('PRODUCT');
const siteLocales = ref<string[]>(['zh-CN', 'en-US']);
const defaultLocale = ref<string>('zh-CN');
const categories = ref<PortalCategoryVO[]>([]);
const categoryOptions = computed(() => flattenCategoryTree(categories.value, defaultLocale.value));

const tableRef = ref<AtengTableInstance<PortalEntryAdminVO>>();
const selectedIds = ref<string[]>([]);

const entryDrawerVisible = ref<boolean>(false);
const entryDrawerMode = ref<'create' | 'edit'>('create');
const activeEntryId = ref<string>('');

const categoryDrawerVisible = ref<boolean>(false);

const scheduleDialogVisible = ref<boolean>(false);
const scheduleTarget = ref<PortalEntryAdminVO | null>(null);
const schedulePublishTime = ref<string>('');

const previewDialogVisible = ref<boolean>(false);
const previewTokenResult = ref<PortalPreviewTokenVO | null>(null);

const pagination = usePagination<PortalEntryAdminVO, PortalEntryPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<PortalEntryAdminVO>([], 0));
    }
    return getPortalEntryPage({
      ...rawParams,
      entryType: activeEntryType.value,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      categoryId: undefined,
      status: undefined,
      featured: undefined,
      pinned: undefined,
      keyword: undefined,
    },
  },
);

function asEntryRow(row: unknown): PortalEntryAdminVO {
  return row as PortalEntryAdminVO;
}

async function loadSiteLocales(): Promise<void> {
  if (!authStore.hasPermission(PORTAL_PERMS.SITE_VIEW)) return;
  try {
    const site = await getPortalSite();
    if (site.enabledLocales.length > 0) {
      siteLocales.value = site.enabledLocales;
      defaultLocale.value = site.defaultLocale || site.enabledLocales[0] || 'zh-CN';
    }
  } catch {
    // 忽略无站点读权限场景
  }
}

async function loadCategoriesForCurrentType(): Promise<void> {
  if (activeEntryType.value === 'PAGE') {
    categories.value = [];
    return;
  }
  try {
    categories.value = await listPortalCategories(activeEntryType.value as PortalCategoryType, true);
  } catch {
    categories.value = [];
  }
}

function handleTabChange(): void {
  pagination.query.categoryId = undefined;
  selectedIds.value = [];
  void loadCategoriesForCurrentType();
  void pagination.search();
}

function handleSelectionChange(rows: PortalEntryAdminVO[]): void {
  selectedIds.value = rows.map(r => r.id);
}

function openCreateEntry(): void {
  entryDrawerMode.value = 'create';
  activeEntryId.value = '';
  entryDrawerVisible.value = true;
}

function openEditEntry(row: PortalEntryAdminVO): void {
  entryDrawerMode.value = 'edit';
  activeEntryId.value = row.id;
  entryDrawerVisible.value = true;
}

async function handleInstantPublish(row: PortalEntryAdminVO): Promise<void> {
  if (!canPublish.value) return;
  try {
    await publishPortalEntry(row.id);
    ElMessage.success(`已发布【${row.defaultTitle || row.slug}】`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '发布内容失败'));
    }
  }
}

function openScheduleDialog(row: PortalEntryAdminVO): void {
  scheduleTarget.value = row;
  schedulePublishTime.value = row.publishTime ?? '';
  scheduleDialogVisible.value = true;
}

async function handleConfirmSchedule(): Promise<boolean> {
  if (!scheduleTarget.value || !schedulePublishTime.value) {
    ElMessage.warning('请选择晚于当前时间的定时发布时间');
    return false;
  }
  try {
    await publishPortalEntry(scheduleTarget.value.id, schedulePublishTime.value);
    ElMessage.success('已设置定时发布');
    await pagination.refresh();
    return true;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '设置定时发布失败'));
    }
    return false;
  }
}

async function handleOffline(row: PortalEntryAdminVO): Promise<void> {
  if (!canPublish.value) return;
  try {
    await offlinePortalEntry(row.id);
    ElMessage.success(`已下线【${row.defaultTitle || row.slug}】`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '下线内容失败'));
    }
  }
}

async function handlePreviewEntry(row: PortalEntryAdminVO): Promise<void> {
  if (!canPreview.value) return;
  try {
    previewTokenResult.value = await createPortalPreviewToken({
      targetType: 'ENTRY',
      targetId: row.id,
      locale: defaultLocale.value,
    });
    previewDialogVisible.value = true;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '签发单篇预览令牌失败'));
    }
  }
}

async function handleDeleteIds(ids: string[], label: string): Promise<void> {
  if (!canDelete.value || ids.length === 0) return;
  try {
    await ElMessageBox.confirm(`确认删除${label}吗？`, '删除内容确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }

  try {
    await deletePortalEntries(ids);
    selectedIds.value = [];
    ElMessage.success('已删除所选内容');
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除内容失败'));
    }
  }
}

function handleDrawerPreviewReady(tokenVo: PortalPreviewTokenVO): void {
  previewTokenResult.value = tokenVo;
  previewDialogVisible.value = true;
}

onMounted(() => {
  void Promise.all([loadSiteLocales(), loadCategoriesForCurrentType()]);
});

let activatedOnce = false;
onActivated(() => {
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void pagination.refresh();
  }
});
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-portal-entries-page"
    :class="pageContainerClass"
    class="flex flex-col gap-3"
  >
    <!-- 顶部 5 业务类型 Tabs 与分类管理入口 -->
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface px-4 pt-2"
    >
      <el-tabs
        v-model="activeEntryType"
        data-testid="portal-entries-type-tabs"
        class="flex-1"
        @tab-change="handleTabChange"
      >
        <el-tab-pane
          v-for="tab in PORTAL_ENTRY_TYPE_OPTIONS"
          :key="tab.value"
          :label="tab.label"
          :name="tab.value"
        />
      </el-tabs>

      <el-button
        v-if="canManageCategory && activeEntryType !== 'PAGE'"
        data-testid="portal-entries-category-btn"
        native-type="button"
        size="small"
        plain
        :icon="FolderOpened"
        class="mb-2"
        @click="categoryDrawerVisible = true"
      >
        分类管理
      </el-button>
    </div>

    <div class="min-h-0 flex-1">
      <AtengTable
        ref="tableRef"
        :pagination="pagination"
        data-testid="portal-entries-table"
        row-key="id"
        :storage-key="STORAGE_KEY"
        :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
        :show-batch-bar="false"
        :auto-height="tableAutoHeight"
        :auto-height-mode="tableAutoHeightMode"
        empty-description="当前类型下暂无内容条目"
        @selection-change="handleSelectionChange"
      >
        <template #query>
          <AtengQueryForm
            :model="pagination.query"
            :cols="QUERY_COLS"
            :default-collapsed="false"
            :loading-delay="QUERY_FORM_LOADING_DELAY"
          >
            <el-form-item v-if="activeEntryType !== 'PAGE'" label="所属分类">
              <el-select v-model="pagination.query.categoryId" clearable placeholder="全部分类">
                <el-option
                  v-for="opt in categoryOptions"
                  :key="opt.id"
                  :label="opt.label"
                  :value="opt.id"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="发布状态">
              <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
                <el-option
                  v-for="opt in PORTAL_ENTRY_STATUS_OPTIONS"
                  :key="opt.value"
                  :label="opt.label"
                  :value="opt.value"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="关键词">
              <el-input
                v-model="pagination.query.keyword"
                clearable
                placeholder="标题或 Slug"
              />
            </el-form-item>

            <el-form-item label="精选推荐">
              <el-select v-model="pagination.query.featured" clearable placeholder="全部">
                <el-option label="仅精选" :value="1" />
                <el-option label="非精选" :value="0" />
              </el-select>
            </el-form-item>
          </AtengQueryForm>
        </template>

        <template #toolbar-left>
          <el-button
            v-if="canCreate"
            data-testid="portal-entry-create-btn"
            native-type="button"
            type="primary"
            :icon="Plus"
            @click="openCreateEntry"
          >
            新增{{ resolveEntryTypeMeta(activeEntryType).label }}
          </el-button>
          <el-button
            v-if="canDelete"
            native-type="button"
            type="danger"
            plain
            :icon="Delete"
            :disabled="selectedIds.length === 0"
            @click="handleDeleteIds(selectedIds, `选中的 ${selectedIds.length} 条内容`)"
          >
            批量删除
          </el-button>
        </template>

        <el-table-column type="selection" width="48" />
        <el-table-column prop="id" label="ID" width="180" />
        <el-table-column prop="defaultTitle" label="默认标题" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="flex items-center gap-1.5">
              <el-tag v-if="asEntryRow(row).isPinned === 1" size="small" type="danger" effect="plain">
                置顶
              </el-tag>
              <el-tag
                v-if="asEntryRow(row).isFeatured === 1"
                size="small"
                type="warning"
                effect="plain"
              >
                精选
              </el-tag>
              <span class="truncate font-medium text-ink">
                {{ asEntryRow(row).defaultTitle || asEntryRow(row).slug }}
              </span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="slug" label="Slug" width="150" show-overflow-tooltip />
        <el-table-column prop="categoryName" label="分类" width="120" show-overflow-tooltip>
          <template #default="{ row }">{{ asEntryRow(row).categoryName || '-' }}</template>
        </el-table-column>
        <el-table-column prop="status" label="状态" width="96" align="center">
          <template #default="{ row }">
            <el-tag :type="resolveEntryStatusMeta(asEntryRow(row).status).tagType" size="small">
              {{ resolveEntryStatusMeta(asEntryRow(row).status).label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="availableLocales" label="已译语种" width="130">
          <template #default="{ row }">
            {{ asEntryRow(row).availableLocales.join(', ') || '-' }}
          </template>
        </el-table-column>
        <el-table-column prop="viewCount" label="浏览" width="80" align="right">
          <template #default="{ row }">
            <span class="tabular-nums">{{ asEntryRow(row).viewCount }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="publishTime" label="发布时间" width="168">
          <template #default="{ row }">
            <span class="tabular-nums">{{ asEntryRow(row).publishTime || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="updateTime" label="更新时间" width="168">
          <template #default="{ row }">
            <span class="tabular-nums">{{ asEntryRow(row).updateTime || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="260" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-if="canUpdate"
              :data-testid="`portal-entry-edit-${asEntryRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="Edit"
              @click="openEditEntry(asEntryRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canPublish && asEntryRow(row).status !== 'PUBLISHED'"
              native-type="button"
              type="success"
              link
              size="small"
              @click="handleInstantPublish(asEntryRow(row))"
            >
              发布
            </el-button>
            <el-button
              v-if="canPublish && asEntryRow(row).status !== 'PUBLISHED'"
              native-type="button"
              type="warning"
              link
              size="small"
              :icon="Clock"
              @click="openScheduleDialog(asEntryRow(row))"
            >
              定时
            </el-button>
            <el-button
              v-if="canPublish && asEntryRow(row).status === 'PUBLISHED'"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="handleOffline(asEntryRow(row))"
            >
              下线
            </el-button>
            <el-button
              v-if="canPreview"
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="View"
              @click="handlePreviewEntry(asEntryRow(row))"
            >
              预览
            </el-button>
            <el-button
              v-if="canDelete"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDeleteIds([asEntryRow(row).id], `【${asEntryRow(row).defaultTitle || asEntryRow(row).slug}】`)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
      </AtengTable>
    </div>

    <PortalEntryFormDrawer
      v-model="entryDrawerVisible"
      :mode="entryDrawerMode"
      :entry-type="activeEntryType"
      :entry-id="activeEntryId"
      :categories="categories"
      :locales="siteLocales"
      :default-locale="defaultLocale"
      :can-preview="canPreview"
      @saved="pagination.refresh"
      @preview-ready="handleDrawerPreviewReady"
    />

    <PortalCategoryManageDrawer
      v-if="activeEntryType !== 'PAGE'"
      v-model="categoryDrawerVisible"
      :entry-type="(activeEntryType as PortalCategoryType)"
      :locales="siteLocales"
      :default-locale="defaultLocale"
      :can-manage="canManageCategory"
      @changed="loadCategoriesForCurrentType"
    />

    <AtengDialog
      v-model="scheduleDialogVisible"
      title="设置定时发布时间"
      width="420px"
      :before-confirm="handleConfirmSchedule"
    >
      <div class="flex flex-col gap-3">
        <span class="text-xs text-ink-muted">
          选择晚于当前时间的时间点，后端每 60 秒自动执行租户门控定时发布。
        </span>
        <el-date-picker
          v-model="schedulePublishTime"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          placeholder="选择定时发布时间"
          class="!w-full"
        />
      </div>
    </AtengDialog>

    <PortalPreviewResultDialog v-model:visible="previewDialogVisible" :preview="previewTokenResult" />
  </section>
</template>

<style scoped></style>
