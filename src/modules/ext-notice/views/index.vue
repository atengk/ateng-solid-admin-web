<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDropdown,
  ElDropdownItem,
  ElDropdownMenu,
  ElFormItem,
  ElIcon,
  ElInput,
  ElMessage,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { ArrowDown, Delete, Plus } from '@element-plus/icons-vue';
import {
  AtengDateRange,
  AtengDictSelect,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { withDictPreload } from '@/utils/dict';
import {
  cancelExtNoticeSchedule,
  deleteExtNotices,
  getExtNoticePage,
  revokeExtNotice,
  type ExtNoticeQuery,
  type ExtNoticeVO,
} from '../api/notice';
import NoticeFormDrawer from '../components/NoticeFormDrawer.vue';
import NoticeManageDetailDrawer from '../components/NoticeManageDetailDrawer.vue';
import NoticePublishDialog from '../components/NoticePublishDialog.vue';
import NoticeReceiptsDialog from '../components/NoticeReceiptsDialog.vue';
import {
  buildNoticeTimeShortcuts,
  canCancelScheduleNotice,
  canDeleteNotice,
  canEditNotice,
  canPublishNotice,
  canRevokeNotice,
  canViewReceiptsNotice,
  createNoticeTimeRangeBinding,
  formatNoticeReadSummary,
  MAX_BATCH_DELETE_COUNT,
  NOTICE_QUERY_PICKER_TIME,
  resetNoticeDateRange,
  resolveNoticeLevelMeta,
  resolveNoticeStatusMeta,
  resolveNoticeTargetTypeMeta,
  resolveNoticeTypeMeta,
} from '../noticeHelper';

/**
 * 通知公告与站内信管理中心视图（ext/notice/index）：
 * - 严格按 1440px 列宽预算（<=1146px）与默认隐藏列收敛列密度；
 * - 严格执行草稿/待发布/已发布/已撤回状态机流转、不可逆撤回二次确认与复制新建草稿。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'ExtNotice' });

const STORAGE_KEY = 'ext:table:ext-notice';
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;
const DEFAULT_HIDDEN_COLUMNS = ['id', 'publishUserName', 'createTime'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<ExtNoticeVO>>();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const hasRowActions = computed<boolean>(() =>
  authStore.hasPermission([
    'ext:notice:list',
    'ext:notice:create',
    'ext:notice:update',
    'ext:notice:publish',
    'ext:notice:revoke',
    'ext:notice:delete',
  ]),
);

const pagination = usePagination<ExtNoticeVO, ExtNoticeQuery>(
  params =>
    withDictPreload(['noticeType', 'noticeLevel', 'noticeStatus', 'noticeTargetType'], () =>
      getExtNoticePage(params),
    ),
  {
    defaultSize: 10,
    defaultParams: {
      beginTime: undefined,
      endTime: undefined,
    },
  },
);

const timeRange = createNoticeTimeRangeBinding(pagination.query);
const timeShortcuts = buildNoticeTimeShortcuts();
const selectedRows = ref<ExtNoticeVO[]>([]);

const formDrawerVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit' | 'copy'>('create');
const activeFormNoticeId = ref<string | undefined>(undefined);

const detailDrawerVisible = ref<boolean>(false);
const activeDetailNoticeId = ref<string | undefined>(undefined);

const publishDialogVisible = ref<boolean>(false);
const publishTarget = ref<ExtNoticeVO | null>(null);

const receiptsDialogVisible = ref<boolean>(false);
const receiptsTarget = ref<ExtNoticeVO | null>(null);

function asNoticeRow(row: unknown): ExtNoticeVO {
  return row as ExtNoticeVO;
}

function clearTableSelection(): void {
  selectedRows.value = [];
  tableRef.value?.clearSelection?.();
}

function handleQueryReset(): void {
  resetNoticeDateRange(pagination.query);
}

function openCreateDrawer(): void {
  formMode.value = 'create';
  activeFormNoticeId.value = undefined;
  formDrawerVisible.value = true;
}

function openEditDrawer(row: ExtNoticeVO): void {
  if (!canEditNotice(row.status)) {
    return;
  }
  formMode.value = 'edit';
  activeFormNoticeId.value = row.id;
  formDrawerVisible.value = true;
}

function openCopyDrawer(row: ExtNoticeVO): void {
  formMode.value = 'copy';
  activeFormNoticeId.value = row.id;
  formDrawerVisible.value = true;
}

function openDetailDrawer(row: ExtNoticeVO): void {
  activeDetailNoticeId.value = row.id;
  detailDrawerVisible.value = true;
}

function openPublishDialog(row: ExtNoticeVO): void {
  if (!canPublishNotice(row.status)) {
    return;
  }
  publishTarget.value = row;
  publishDialogVisible.value = true;
}

function openReceiptsDialog(row: ExtNoticeVO): void {
  if (!canViewReceiptsNotice(row.status)) {
    return;
  }
  receiptsTarget.value = row;
  receiptsDialogVisible.value = true;
}

function handleCancelSchedule(row: ExtNoticeVO): void {
  if (!canCancelScheduleNotice(row.status)) {
    return;
  }
  void runConfirmedAction({
    title: '退回草稿确认',
    message: `确认取消【${row.title}】的定时发布计划并退回草稿状态吗？`,
    confirmButtonText: '确认退回草稿',
    successMessage: `已将【${row.title}】退回草稿`,
    errorFallback: '退回草稿失败，请稍后重试',
    execute: () => cancelExtNoticeSchedule(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

function handleRevokeNotice(row: ExtNoticeVO): void {
  if (!canRevokeNotice(row.status)) {
    return;
  }
  void runConfirmedAction({
    title: '不可逆撤回确认',
    message: `撤回操作不可逆，【${row.title}】将立即从全体收件人的收件箱与未读数中隐身且无法再次编辑发布。确认撤回吗？`,
    confirmButtonText: '确认撤回',
    successMessage: `已撤回通知【${row.title}】`,
    errorFallback: '撤回通知失败，请稍后重试',
    execute: () => revokeExtNotice(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

function confirmAndDelete(
  targetIds: string | string[],
  confirmMessage: string,
  successMessage: string,
): void {
  void runConfirmedAction({
    title: '删除通知确认',
    message: confirmMessage,
    confirmButtonText: '确认删除',
    successMessage,
    errorFallback: '删除通知失败，请稍后重试',
    execute: () => deleteExtNotices(targetIds),
    onSuccess: async () => {
      clearTableSelection();
      await pagination.refresh();
    },
  });
}

function handleDeleteSingle(row: ExtNoticeVO): void {
  if (!canDeleteNotice(row.status)) {
    return;
  }
  confirmAndDelete(
    row.id,
    `确认删除通知【${row.title}】吗？删除后将无法恢复。`,
    `已删除通知【${row.title}】`,
  );
}

function handleBatchDelete(): void {
  if (selectedRows.value.length === 0) {
    return;
  }
  if (selectedRows.value.length > MAX_BATCH_DELETE_COUNT) {
    ElMessage.warning(
      `单次批量删除最多支持 ${MAX_BATCH_DELETE_COUNT} 条通知，当前已勾选 ${selectedRows.value.length} 条，请缩减后再试`,
    );
    return;
  }
  const nonDeletable = selectedRows.value.filter(row => !canDeleteNotice(row.status));
  if (nonDeletable.length > 0) {
    ElMessage.warning('仅草稿或已撤回状态的通知允许删除，请先取消勾选待发布或已发布记录');
    return;
  }
  const ids = selectedRows.value.map(item => item.id);
  confirmAndDelete(
    ids,
    `确认批量删除已选中的 ${ids.length} 条通知吗？删除后不可恢复。`,
    `已删除选中的 ${ids.length} 条通知`,
  );
}

function hasMoreActions(row: ExtNoticeVO): boolean {
  return (
    authStore.hasPermission('ext:notice:create') ||
    (canDeleteNotice(row.status) && authStore.hasPermission('ext:notice:delete'))
  );
}

function handleMoreCommand(row: ExtNoticeVO, command: string | number | Record<string, unknown>): void {
  if (command === 'copy') {
    openCopyDrawer(row);
    return;
  }
  if (command === 'delete') {
    handleDeleteSingle(row);
    return;
  }
  if (command === 'revoke') {
    handleRevokeNotice(row);
    return;
  }
  if (command === 'cancel-schedule') {
    handleCancelSchedule(row);
  }
}

function handleMutated(): void {
  void pagination.refresh();
}
</script>

<template>
  <section data-testid="ext-notice-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      v-model:selected-rows="selectedRows"
      :pagination="pagination"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无通知公告记录"
      search-empty-description="未检索到匹配的通知记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item label="通知标题" prop="title">
            <el-input
              v-model="pagination.query.title"
              data-testid="ext-notice-query-title"
              clearable
              placeholder="请输入通知标题"
            />
          </el-form-item>
          <el-form-item label="通知体裁" prop="noticeType">
            <AtengDictSelect
              v-model="pagination.query.noticeType"
              data-testid="ext-notice-query-type"
              dict-code="noticeType"
              value-type="string"
              placeholder="全部体裁"
            />
          </el-form-item>
          <el-form-item label="重要程度" prop="level">
            <AtengDictSelect
              v-model="pagination.query.level"
              data-testid="ext-notice-query-level"
              dict-code="noticeLevel"
              value-type="string"
              placeholder="全部级别"
            />
          </el-form-item>
          <el-form-item label="发布状态" prop="status">
            <AtengDictSelect
              v-model="pagination.query.status"
              data-testid="ext-notice-query-status"
              dict-code="noticeStatus"
              value-type="string"
              placeholder="全部状态"
            />
          </el-form-item>
          <el-form-item label="投递范围" prop="targetType">
            <AtengDictSelect
              v-model="pagination.query.targetType"
              data-testid="ext-notice-query-target-type"
              dict-code="noticeTargetType"
              value-type="string"
              placeholder="全部范围"
            />
          </el-form-item>
          <el-form-item label="创建时间" prop="beginTime">
            <AtengDateRange
              v-model="timeRange"
              :name="['beginTime', 'endTime']"
              data-testid="ext-notice-query-time"
              type="datetimerange"
              range-separator="至"
              start-placeholder="开始时间"
              end-placeholder="结束时间"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              :default-time="NOTICE_QUERY_PICKER_TIME"
              :shortcuts="timeShortcuts"
              clearable
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="'ext:notice:create'"
          data-testid="ext-notice-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增通知
        </el-button>
        <el-button
          v-permission="'ext:notice:delete'"
          data-testid="ext-notice-batch-delete-btn"
          type="danger"
          plain
          :disabled="selectedRows.length === 0"
          :icon="Delete"
          @click="handleBatchDelete"
        >
          批量删除{{ selectedRows.length > 0 ? ` (${selectedRows.length})` : '' }}
        </el-button>
      </template>

      <el-table-column type="selection" width="48" align="center" />

      <el-table-column prop="id" label="通知 ID" min-width="170" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asNoticeRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="title" label="通知标题" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asNoticeRow(row).title }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="noticeType" label="体裁" width="88" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeTypeMeta(asNoticeRow(row).noticeType).tagType"
            :effect="resolveNoticeTypeMeta(asNoticeRow(row).noticeType).effect"
          >
            {{ resolveNoticeTypeMeta(asNoticeRow(row).noticeType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="level" label="级别" width="84" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeLevelMeta(asNoticeRow(row).level).tagType"
            :effect="resolveNoticeLevelMeta(asNoticeRow(row).level).effect"
          >
            {{ resolveNoticeLevelMeta(asNoticeRow(row).level).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="92" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeStatusMeta(asNoticeRow(row).status).tagType"
            :effect="resolveNoticeStatusMeta(asNoticeRow(row).status).effect"
          >
            {{ resolveNoticeStatusMeta(asNoticeRow(row).status).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="targetType" label="投递范围" width="100" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeTargetTypeMeta(asNoticeRow(row).targetType).tagType"
            :effect="resolveNoticeTargetTypeMeta(asNoticeRow(row).targetType).effect"
          >
            {{ resolveNoticeTargetTypeMeta(asNoticeRow(row).targetType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="readCount" label="已读统计" width="110" align="center">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatNoticeReadSummary(asNoticeRow(row)) }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="publishUserName" label="发布人" width="100" show-overflow-tooltip>
        <template #default="{ row }">
          <span>{{ asNoticeRow(row).publishUserName || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="publishTime" label="发布时间" width="164">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asNoticeRow(row).publishTime || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="164">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asNoticeRow(row).createTime || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="228" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-notice-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              v-permission="'ext:notice:list'"
              :data-testid="`ext-notice-detail-btn-${asNoticeRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asNoticeRow(row))"
            >
              详情
            </el-button>

            <el-button
              v-if="canEditNotice(asNoticeRow(row).status)"
              v-permission="'ext:notice:update'"
              :data-testid="`ext-notice-edit-btn-${asNoticeRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asNoticeRow(row))"
            >
              编辑
            </el-button>

            <el-button
              v-if="canPublishNotice(asNoticeRow(row).status)"
              v-permission="'ext:notice:publish'"
              :data-testid="`ext-notice-publish-btn-${asNoticeRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openPublishDialog(asNoticeRow(row))"
            >
              发布
            </el-button>

            <el-button
              v-if="canViewReceiptsNotice(asNoticeRow(row).status)"
              v-permission="'ext:notice:list'"
              :data-testid="`ext-notice-receipts-btn-${asNoticeRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openReceiptsDialog(asNoticeRow(row))"
            >
              回执
            </el-button>

            <el-button
              v-if="canRevokeNotice(asNoticeRow(row).status)"
              v-permission="'ext:notice:revoke'"
              :data-testid="`ext-notice-revoke-btn-${asNoticeRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleRevokeNotice(asNoticeRow(row))"
            >
              撤回
            </el-button>

            <el-button
              v-if="canCancelScheduleNotice(asNoticeRow(row).status)"
              v-permission="'ext:notice:publish'"
              :data-testid="`ext-notice-cancel-schedule-btn-${asNoticeRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="handleCancelSchedule(asNoticeRow(row))"
            >
              退回草稿
            </el-button>

            <el-dropdown
              v-if="hasMoreActions(asNoticeRow(row))"
              trigger="click"
              @command="cmd => handleMoreCommand(asNoticeRow(row), cmd)"
            >
              <el-button
                :data-testid="`ext-notice-more-btn-${asNoticeRow(row).id}`"
                type="primary"
                link
                size="small"
              >
                更多
                <el-icon class="ml-0.5"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-if="authStore.hasPermission('ext:notice:create')"
                    command="copy"
                  >
                    复制新建
                  </el-dropdown-item>
                  <el-dropdown-item
                    v-if="
                      canDeleteNotice(asNoticeRow(row).status) &&
                      authStore.hasPermission('ext:notice:delete')
                    "
                    command="delete"
                  >
                    删除通知
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <NoticeFormDrawer
      v-model="formDrawerVisible"
      :mode="formMode"
      :notice-id="activeFormNoticeId"
      @saved="handleMutated"
    />

    <NoticeManageDetailDrawer
      v-model="detailDrawerVisible"
      :notice-id="activeDetailNoticeId"
      @view-receipts="openReceiptsDialog"
    />

    <NoticePublishDialog
      v-model="publishDialogVisible"
      :notice="publishTarget"
      @published="handleMutated"
    />

    <NoticeReceiptsDialog v-model="receiptsDialogVisible" :notice="receiptsTarget" />
  </section>
</template>

<style scoped>
.ext-notice-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
