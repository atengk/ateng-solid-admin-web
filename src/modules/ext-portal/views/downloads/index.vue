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
import { Delete, Edit, FolderOpened, Plus } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deletePortalDownloads,
  getPortalDownloadPage,
  getPortalSite,
  listPortalCategories,
  updatePortalDownloadStatus,
  type PortalCategoryVO,
  type PortalDownloadAdminVO,
  type PortalDownloadPageQuery,
} from '../../api/portal';
import PortalCategoryManageDrawer from '../../components/PortalCategoryManageDrawer.vue';
import PortalDownloadFormDialog from '../../components/PortalDownloadFormDialog.vue';
import {
  PORTAL_PERMS,
  flattenCategoryTree,
  formatFileSize,
  resolveLocalizedText,
} from '../../portalHelper';

/**
 * 门户公开资料下载台账管理页（ext/portal/downloads/index · 菜单 70500）：
 * 支持分类与关键词检索、展示封面/规格/实时下载计数、状态一键切换与集成 50MB 原始流直传的新增/编辑弹窗。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalDownloads' });

const STORAGE_KEY = 'ext:table:ext-portal-downloads';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'createTime'] as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.DOWNLOAD_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOWNLOAD_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOWNLOAD_UPDATE));
const canDelete = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.DOWNLOAD_DELETE));
const canManageCategory = computed<boolean>(() =>
  authStore.hasPermission(PORTAL_PERMS.CATEGORY_MANAGE),
);

const siteLocales = ref<string[]>(['zh-CN', 'en-US']);
const defaultLocale = ref<string>('zh-CN');
const categories = ref<PortalCategoryVO[]>([]);
const categoryOptions = computed(() => flattenCategoryTree(categories.value, defaultLocale.value));

const tableRef = ref<AtengTableInstance<PortalDownloadAdminVO>>();
const selectedIds = ref<string[]>([]);

const dialogVisible = ref<boolean>(false);
const dialogMode = ref<'create' | 'edit'>('create');
const activeDownloadId = ref<string>('');
const categoryDrawerVisible = ref<boolean>(false);

const pagination = usePagination<PortalDownloadAdminVO, PortalDownloadPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<PortalDownloadAdminVO>([], 0));
    }
    return getPortalDownloadPage({
      ...rawParams,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      categoryId: undefined,
      status: undefined,
      keyword: undefined,
    },
  },
);

function asDownloadRow(row: unknown): PortalDownloadAdminVO {
  return row as PortalDownloadAdminVO;
}

async function loadMeta(): Promise<void> {
  if (authStore.hasPermission(PORTAL_PERMS.SITE_VIEW)) {
    try {
      const site = await getPortalSite();
      if (site.enabledLocales.length > 0) {
        siteLocales.value = site.enabledLocales;
        defaultLocale.value = site.defaultLocale || site.enabledLocales[0] || 'zh-CN';
      }
    } catch {
      // 保持默认语种
    }
  }
  try {
    categories.value = await listPortalCategories('DOWNLOAD', true);
  } catch {
    categories.value = [];
  }
}

function openCreate(): void {
  dialogMode.value = 'create';
  activeDownloadId.value = '';
  dialogVisible.value = true;
}

function openEdit(row: PortalDownloadAdminVO): void {
  dialogMode.value = 'edit';
  activeDownloadId.value = row.id;
  dialogVisible.value = true;
}

function handleSelectionChange(rows: PortalDownloadAdminVO[]): void {
  selectedIds.value = rows.map(r => r.id);
}

async function handleToggleStatus(row: PortalDownloadAdminVO, nextVal: boolean): Promise<void> {
  if (!canUpdate.value) return;
  const target: 0 | 1 = nextVal ? 1 : 0;
  try {
    const updated = await updatePortalDownloadStatus(row.id, target);
    row.status = updated.status;
    ElMessage.success(target === 1 ? '公开资料已上线' : '公开资料已下线');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换公开资料状态失败'));
    }
  }
}

async function handleDeleteIds(ids: string[], label: string): Promise<void> {
  if (!canDelete.value || ids.length === 0) return;
  try {
    await ElMessageBox.confirm(`确认删除${label}吗？`, '删除资料确认', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }
  try {
    await deletePortalDownloads(ids);
    selectedIds.value = [];
    ElMessage.success('已删除公开资料');
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除公开资料失败'));
    }
  }
}

onMounted(() => {
  void loadMeta();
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
    data-testid="ext-portal-downloads-page"
    :class="pageContainerClass"
  >
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="portal-downloads-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无门户公开资料"
      @selection-change="handleSelectionChange"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="资料分类">
            <el-select v-model="pagination.query.categoryId" clearable placeholder="全部分类">
              <el-option
                v-for="opt in categoryOptions"
                :key="opt.id"
                :label="opt.label"
                :value="opt.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="上下线状态">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option label="已上线" :value="1" />
              <el-option label="已下线" :value="0" />
            </el-select>
          </el-form-item>

          <el-form-item label="关键词">
            <el-input v-model="pagination.query.keyword" clearable placeholder="标题或文件名" />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canCreate"
          data-testid="portal-download-create-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新增公开资料
        </el-button>
        <el-button
          v-if="canManageCategory"
          native-type="button"
          plain
          :icon="FolderOpened"
          @click="categoryDrawerVisible = true"
        >
          资料分类
        </el-button>
        <el-button
          v-if="canDelete"
          native-type="button"
          type="danger"
          plain
          :icon="Delete"
          :disabled="selectedIds.length === 0"
          @click="handleDeleteIds(selectedIds, `选中的 ${selectedIds.length} 份资料`)"
        >
          批量删除
        </el-button>
      </template>

      <el-table-column type="selection" width="48" />
      <el-table-column prop="id" label="ID" width="180" />
      <el-table-column label="封面" width="74" align="center">
        <template #default="{ row }">
          <el-image
            v-if="asDownloadRow(row).coverUrl"
            :src="asDownloadRow(row).coverUrl!"
            fit="cover"
            alt="资料封面"
            class="h-10 w-10 rounded-[var(--solid-radius-sm)] border border-border"
          />
          <span v-else class="text-xs text-ink-muted">-</span>
        </template>
      </el-table-column>
      <el-table-column prop="defaultTitle" label="资料标题" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">
            {{
              asDownloadRow(row).defaultTitle ||
              resolveLocalizedText(asDownloadRow(row).titleI18n, defaultLocale, asDownloadRow(row).fileName)
            }}
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="categoryName" label="分类" width="120" show-overflow-tooltip>
        <template #default="{ row }">{{ asDownloadRow(row).categoryName || '-' }}</template>
      </el-table-column>
      <el-table-column prop="fileName" label="文件规格" min-width="190" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <el-tag size="small" effect="plain">{{ asDownloadRow(row).fileExt.toUpperCase() }}</el-tag>
            <span class="truncate text-xs text-ink">{{ asDownloadRow(row).fileName }}</span>
            <span class="shrink-0 tabular-nums text-xs text-ink-muted">
              ({{ formatFileSize(asDownloadRow(row).fileSize) }})
            </span>
          </div>
        </template>
      </el-table-column>
      <el-table-column prop="versionLabel" label="版本" width="90" align="center">
        <template #default="{ row }">{{ asDownloadRow(row).versionLabel || '-' }}</template>
      </el-table-column>
      <el-table-column prop="downloadCount" label="下载数" width="86" align="right">
        <template #default="{ row }">
          <span class="tabular-nums font-medium">{{ asDownloadRow(row).downloadCount }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="status" label="状态" width="90" align="center">
        <template #default="{ row }">
          <el-switch
            v-if="canUpdate"
            :model-value="asDownloadRow(row).status === 1"
            inline-prompt
            active-text="上线"
            inactive-text="下线"
            @change="val => handleToggleStatus(asDownloadRow(row), Boolean(val))"
          />
          <el-tag v-else :type="asDownloadRow(row).status === 1 ? 'success' : 'info'" size="small">
            {{ asDownloadRow(row).status === 1 ? '已上线' : '已下线' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="createTime" label="创建时间" width="168">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asDownloadRow(row).createTime || '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            v-if="canUpdate"
            :data-testid="`portal-download-edit-${asDownloadRow(row).id}`"
            native-type="button"
            type="primary"
            link
            size="small"
            :icon="Edit"
            @click="openEdit(asDownloadRow(row))"
          >
            编辑
          </el-button>
          <el-button
            v-if="canDelete"
            native-type="button"
            type="danger"
            link
            size="small"
            :icon="Delete"
            @click="
              handleDeleteIds(
                [asDownloadRow(row).id],
                `【${asDownloadRow(row).defaultTitle || asDownloadRow(row).fileName}】`,
              )
            "
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>

    <PortalDownloadFormDialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :download-id="activeDownloadId"
      :categories="categories"
      :locales="siteLocales"
      :default-locale="defaultLocale"
      @saved="pagination.refresh"
    />

    <PortalCategoryManageDrawer
      v-model="categoryDrawerVisible"
      entry-type="DOWNLOAD"
      :locales="siteLocales"
      :default-locale="defaultLocale"
      :can-manage="canManageCategory"
      @changed="loadMeta"
    />
  </section>
</template>

<style scoped></style>
