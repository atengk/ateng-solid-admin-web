<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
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
  deleteDesktopRelease,
  getDesktopReleasePage,
  updateDesktopReleaseStatus,
  type DesktopReleasePageQuery,
  type DesktopReleaseStatus,
  type DesktopReleaseVO,
} from '../../api/desktop';
import DesktopReleaseFormDialog from '../../components/DesktopReleaseFormDialog.vue';
import {
  DESKTOP_ARCH_OPTIONS,
  DESKTOP_CHANNEL_OPTIONS,
  DESKTOP_PERMS,
  DESKTOP_RELEASE_PUBLISHED_DELETE_TIP,
  DESKTOP_RELEASE_STATUS_OPTIONS,
  DESKTOP_TARGET_OPTIONS,
  formatReleasePlatformArch,
  isDesktopReleasePublishedDeleteError,
  resolveDesktopChannelMeta,
  resolveDesktopReleaseStatusMeta,
} from '../../desktopHelper';

/**
 * 平台桌面端版本发布管理页（ext/desktop/releases/index · 菜单 68100 · platform_only=1）：
 * 支持按通道、目标系统、目标架构、发布状态与关键词多条件检索，提供新增/编辑弹窗、
 * 发布/下线状态一键切换与草稿/下线态删除（已发布态禁用删除并提示须先下线）。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'ExtDesktopReleases' });

const STORAGE_KEY = 'ext:table:ext-desktop-releases';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'releaseNotes', 'remark'] as const;
const QUERY_FORM_COLS: QueryFormResponsiveCols = {
  xs: 1,
  sm: 2,
  md: 3,
  lg: 4,
  xl: 4,
};

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('desktop') && authStore.hasPermission(DESKTOP_PERMS.RELEASE_LIST),
);
const canCreateRelease = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.RELEASE_CREATE),
);
const canUpdateRelease = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.RELEASE_UPDATE),
);
const canPublishRelease = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.RELEASE_PUBLISH),
);
const canDeleteRelease = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.RELEASE_DELETE),
);
const hasAnyRowAction = computed<boolean>(
  () => canUpdateRelease.value || canPublishRelease.value || canDeleteRelease.value,
);

const tableRef = ref<AtengTableInstance<DesktopReleaseVO>>();
const statusUpdatingId = ref<string>('');

const dialogVisible = ref<boolean>(false);
const dialogMode = ref<'create' | 'edit'>('create');
const activeReleaseId = ref<string | undefined>(undefined);

const pagination = usePagination<DesktopReleaseVO, DesktopReleasePageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<DesktopReleaseVO>([], 0));
    }
    return getDesktopReleasePage({
      ...rawParams,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      channel: undefined,
      target: undefined,
      arch: undefined,
      status: undefined,
      keyword: undefined,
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

function asReleaseRow(row: unknown): DesktopReleaseVO {
  return row as DesktopReleaseVO;
}

function openCreateDialog(): void {
  dialogMode.value = 'create';
  activeReleaseId.value = undefined;
  dialogVisible.value = true;
}

function openEditDialog(row: DesktopReleaseVO): void {
  dialogMode.value = 'edit';
  activeReleaseId.value = row.id;
  dialogVisible.value = true;
}

async function handleTogglePublishStatus(row: DesktopReleaseVO): Promise<void> {
  if (!canPublishRelease.value || statusUpdatingId.value === row.id) {
    return;
  }
  const targetStatus: DesktopReleaseStatus = row.status === 0 ? 1 : 0;
  const actionLabel = targetStatus === 0 ? '发布' : '下线';
  const platformLabel = formatReleasePlatformArch(row.target, row.arch);
  try {
    await ElMessageBox.confirm(
      targetStatus === 0
        ? `确认发布 ${row.channel} 通道 ${platformLabel} 版本【${row.version}】吗？发布后将立即参与桌面端 Tauri 更新清单与三态更新策略。`
        : `确认下线 ${row.channel} 通道 ${platformLabel} 版本【${row.version}】吗？下线后不再向桌面端分发此版本。`,
      `${actionLabel}桌面版本确认`,
      {
        type: targetStatus === 0 ? 'info' : 'warning',
        confirmButtonText: `确认${actionLabel}`,
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }

  statusUpdatingId.value = row.id;
  try {
    await updateDesktopReleaseStatus(row.id, targetStatus);
    row.status = targetStatus;
    ElMessage.success(`已${actionLabel}桌面版本【${row.version}】`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(
        resolveContextualErrorMessage(error, `${actionLabel}桌面版本失败，请稍后重试`),
      );
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDelete(row: DesktopReleaseVO): Promise<void> {
  if (!canDeleteRelease.value || row.status === 0) {
    return;
  }
  const platformLabel = formatReleasePlatformArch(row.target, row.arch);
  try {
    await ElMessageBox.confirm(
      `确认删除 ${row.channel} 通道 ${platformLabel} 版本【${row.version}】吗？删除后将无法恢复。`,
      '删除桌面版本确认',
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
    await deleteDesktopRelease(row.id);
    ElMessage.success(`已删除桌面版本【${row.version}】`);
    await pagination.refresh();
  } catch (error) {
    if (isDesktopReleasePublishedDeleteError(error)) {
      await ElMessageBox.alert(DESKTOP_RELEASE_PUBLISHED_DELETE_TIP, '禁止删除已发布版本', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除桌面版本失败，请稍后重试'));
    }
  }
}
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-desktop-releases-page"
    :class="pageContainerClass"
  >
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="desktop-releases-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无桌面端版本发布记录"
      search-empty-description="未检索到匹配的桌面版本记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="发布通道" prop="channel">
            <el-select
              v-model="pagination.query.channel"
              data-testid="desktop-releases-query-channel"
              clearable
              placeholder="全部通道"
            >
              <el-option
                v-for="item in DESKTOP_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="目标平台" prop="target">
            <el-select
              v-model="pagination.query.target"
              data-testid="desktop-releases-query-target"
              clearable
              placeholder="全部平台"
            >
              <el-option
                v-for="item in DESKTOP_TARGET_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="目标架构" prop="arch">
            <el-select
              v-model="pagination.query.arch"
              data-testid="desktop-releases-query-arch"
              clearable
              placeholder="全部架构"
            >
              <el-option
                v-for="item in DESKTOP_ARCH_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="发布状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="desktop-releases-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in DESKTOP_RELEASE_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键词" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              data-testid="desktop-releases-query-keyword"
              clearable
              placeholder="匹配版本号、更新说明或备注"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canCreateRelease"
          data-testid="desktop-release-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDialog"
        >
          新增版本
        </el-button>
      </template>

      <el-table-column prop="id" label="版本 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asReleaseRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="version" label="版本号" width="118" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-semibold text-ink">
            {{ asReleaseRow(row).version }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channel"
        label="通道"
        width="92"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveDesktopChannelMeta(asReleaseRow(row).channel).tagType"
            :effect="resolveDesktopChannelMeta(asReleaseRow(row).channel).effect"
          >
            {{ resolveDesktopChannelMeta(asReleaseRow(row).channel).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="target" label="平台与架构" width="172" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">
            {{ formatReleasePlatformArch(asReleaseRow(row).target, asReleaseRow(row).arch) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="minSupportedVersion" label="最低兼容" width="112" align="center">
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asReleaseRow(row).minSupportedVersion || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="downloadUrl" label="安装包地址" min-width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asReleaseRow(row).downloadUrl || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="发布状态"
        width="104"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveDesktopReleaseStatusMeta(asReleaseRow(row).status).tagType"
            :effect="resolveDesktopReleaseStatusMeta(asReleaseRow(row).status).effect"
          >
            {{ resolveDesktopReleaseStatusMeta(asReleaseRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="publishTime" label="发布时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asReleaseRow(row).publishTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="releaseNotes" label="更新说明" min-width="180" show-overflow-tooltip />

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="hasAnyRowAction"
        label="操作"
        width="184"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-desktop-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canUpdateRelease"
              :data-testid="`desktop-release-edit-btn-${asReleaseRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDialog(asReleaseRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canPublishRelease"
              :data-testid="`desktop-release-publish-btn-${asReleaseRow(row).id}`"
              native-type="button"
              :type="asReleaseRow(row).status === 0 ? 'warning' : 'success'"
              link
              size="small"
              :loading="statusUpdatingId === asReleaseRow(row).id"
              @click="handleTogglePublishStatus(asReleaseRow(row))"
            >
              {{ asReleaseRow(row).status === 0 ? '下线' : '发布' }}
            </el-button>
            <el-tooltip
              v-if="canDeleteRelease && asReleaseRow(row).status === 0"
              :content="DESKTOP_RELEASE_PUBLISHED_DELETE_TIP"
              placement="top"
            >
              <span class="inline-flex">
                <el-button
                  :data-testid="`desktop-release-delete-btn-${asReleaseRow(row).id}`"
                  native-type="button"
                  type="danger"
                  link
                  size="small"
                  disabled
                >
                  删除
                </el-button>
              </span>
            </el-tooltip>
            <el-button
              v-else-if="canDeleteRelease"
              :data-testid="`desktop-release-delete-btn-${asReleaseRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asReleaseRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <DesktopReleaseFormDialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :release-id="activeReleaseId"
      @saved="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-desktop-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
