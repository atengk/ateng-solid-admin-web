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
  deleteMemberAppVersion,
  getMemberAppVersionPage,
  updateMemberAppVersionStatus,
  type MemberAppVersionPageQuery,
  type MemberAppVersionStatus,
  type MemberAppVersionVO,
} from '../../api/member';
import MemberAppVersionFormDialog from '../../components/MemberAppVersionFormDialog.vue';
import {
  APP_VERSION_PUBLISHED_DELETE_TIP,
  MEMBER_APP_PLATFORM_OPTIONS,
  MEMBER_APP_VERSION_STATUS_OPTIONS,
  MEMBER_PERMS,
  isVersionPublishedDeleteError,
  resolveAppPlatformMeta,
  resolveAppVersionStatusMeta,
} from '../../memberHelper';

/**
 * 后台 C 端原生 App 版本发布管理页（ext/member/versions/index · 菜单 66300）：
 * 支持 ANDROID / IOS 平台筛选、状态筛选与关键字查询，提供新增/编辑弹窗、
 * 一键发布/下线状态切换及下线态安全删除（已发布版本禁用删除并附提示）。
 *
 * @author Ateng
 * @since 2026-12-28
 */
defineOptions({ name: 'ExtMemberVersions' });

const STORAGE_KEY = 'ext:table:ext-member-versions';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'updateLog', 'remark'] as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('member') && authStore.hasPermission(MEMBER_PERMS.VERSION_LIST),
);
const canCreateVersion = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.VERSION_CREATE),
);
const canUpdateVersion = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.VERSION_UPDATE),
);
const canDeleteVersion = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.VERSION_DELETE),
);
const canPublishVersion = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.VERSION_PUBLISH),
);
const hasAnyRowAction = computed<boolean>(
  () => canUpdateVersion.value || canPublishVersion.value || canDeleteVersion.value,
);

const tableRef = ref<AtengTableInstance<MemberAppVersionVO>>();
const statusUpdatingId = ref<string>('');

const dialogVisible = ref<boolean>(false);
const dialogMode = ref<'create' | 'edit'>('create');
const activeVersionId = ref<string | undefined>(undefined);

const pagination = usePagination<MemberAppVersionVO, MemberAppVersionPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MemberAppVersionVO>([], 0));
    }
    return getMemberAppVersionPage({
      ...rawParams,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      platform: undefined,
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

function asVersionRow(row: unknown): MemberAppVersionVO {
  return row as MemberAppVersionVO;
}

function openCreateDialog(): void {
  dialogMode.value = 'create';
  activeVersionId.value = undefined;
  dialogVisible.value = true;
}

function openEditDialog(row: MemberAppVersionVO): void {
  dialogMode.value = 'edit';
  activeVersionId.value = row.id;
  dialogVisible.value = true;
}

async function handleTogglePublishStatus(row: MemberAppVersionVO): Promise<void> {
  if (!canPublishVersion.value || statusUpdatingId.value === row.id) {
    return;
  }
  const targetStatus: MemberAppVersionStatus = row.status === 0 ? 1 : 0;
  const actionLabel = targetStatus === 0 ? '发布' : '下线';
  try {
    await ElMessageBox.confirm(
      targetStatus === 0
        ? `确认发布 ${row.platform} 版本【${row.versionName}】（构建号 ${row.versionCode}）吗？发布后将立即参与客户端三态更新检测。`
        : `确认下线 ${row.platform} 版本【${row.versionName}】（构建号 ${row.versionCode}）吗？下线后不再向客户端推荐此版本。`,
      `${actionLabel}版本确认`,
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
    await updateMemberAppVersionStatus(row.id, targetStatus);
    row.status = targetStatus;
    ElMessage.success(`已${actionLabel}版本【${row.versionName}】`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, `${actionLabel}应用版本失败，请稍后重试`));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDelete(row: MemberAppVersionVO): Promise<void> {
  if (!canDeleteVersion.value || row.status === 0) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认删除 ${row.platform} 版本【${row.versionName}】（构建号 ${row.versionCode}）吗？删除后将无法恢复。`,
      '删除应用版本确认',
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
    await deleteMemberAppVersion(row.id);
    ElMessage.success(`已删除版本【${row.versionName}】`);
    await pagination.refresh();
  } catch (error) {
    if (isVersionPublishedDeleteError(error)) {
      await ElMessageBox.alert(APP_VERSION_PUBLISHED_DELETE_TIP, '禁止删除已发布版本', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除应用版本失败，请稍后重试'));
    }
  }
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-member-versions-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="member-versions-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无应用版本发布记录"
      search-empty-description="未检索到匹配的应用版本记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="运行平台" prop="platform">
            <el-select v-model="pagination.query.platform" clearable placeholder="全部平台">
              <el-option
                v-for="item in MEMBER_APP_PLATFORM_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="发布状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MEMBER_APP_VERSION_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键字" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              clearable
              placeholder="匹配版本号、更新日志或备注"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-if="canCreateVersion"
          data-testid="member-version-add-btn"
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
          <span class="font-mono-data text-xs text-ink-secondary">{{ asVersionRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="platform"
        label="平台"
        width="96"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveAppPlatformMeta(asVersionRow(row).platform).tagType"
            :effect="resolveAppPlatformMeta(asVersionRow(row).platform).effect"
          >
            {{ resolveAppPlatformMeta(asVersionRow(row).platform).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="versionName" label="版本号" width="116" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-medium text-ink">
            {{ asVersionRow(row).versionName }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="versionCode" label="构建号" width="96" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink">{{ asVersionRow(row).versionCode }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="minSupportedCode" label="最低兼容" width="112" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asVersionRow(row).minSupportedCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="downloadUrl" label="下载/商店链接" min-width="186" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asVersionRow(row).downloadUrl || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="100"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveAppVersionStatusMeta(asVersionRow(row).status).tagType"
            :effect="resolveAppVersionStatusMeta(asVersionRow(row).status).effect"
          >
            {{ resolveAppVersionStatusMeta(asVersionRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="publishTime" label="发布时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asVersionRow(row).publishTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="updateLog" label="更新日志" min-width="180" show-overflow-tooltip />

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="hasAnyRowAction"
        label="操作"
        width="184"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-member-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canUpdateVersion"
              :data-testid="`member-version-edit-btn-${asVersionRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDialog(asVersionRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canPublishVersion"
              :data-testid="`member-version-publish-btn-${asVersionRow(row).id}`"
              native-type="button"
              :type="asVersionRow(row).status === 0 ? 'warning' : 'success'"
              link
              size="small"
              :loading="statusUpdatingId === asVersionRow(row).id"
              @click="handleTogglePublishStatus(asVersionRow(row))"
            >
              {{ asVersionRow(row).status === 0 ? '下线' : '发布' }}
            </el-button>
            <el-tooltip
              v-if="canDeleteVersion && asVersionRow(row).status === 0"
              :content="APP_VERSION_PUBLISHED_DELETE_TIP"
              placement="top"
            >
              <span class="inline-flex">
                <el-button
                  :data-testid="`member-version-delete-btn-${asVersionRow(row).id}`"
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
              v-else-if="canDeleteVersion"
              :data-testid="`member-version-delete-btn-${asVersionRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asVersionRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MemberAppVersionFormDialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :version-id="activeVersionId"
      @saved="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-member-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
