<script setup lang="ts">
import { ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Check, Hide, View } from '@element-plus/icons-vue';
import {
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
import { withDictPreload } from '@/utils/dict';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getNoticeInboxPage,
  type NoticeInboxQuery,
  type NoticeInboxVO,
} from '../../api/notice';
import NoticeInboxDetailDialog from '../../components/NoticeInboxDetailDialog.vue';
import { useNoticeCenter } from '../../composables/useNoticeCenter';
import {
  resolveNoticeLevelMeta,
  resolveNoticeTargetTypeMeta,
  resolveNoticeTypeMeta,
} from '../../noticeHelper';

/**
 * 终端用户个人收件箱视图（ext/notice/inbox/index）：
 * 仅展示归属租户（ownerTenantId）下本人可见已发布未撤回且未隐藏的通知；
 * 支持按体裁/级别/已读状态/标题检索、单条详情自动已读、一键全部已读及个人隐藏（不伪造已读）。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'ExtNoticeInbox' });

const STORAGE_KEY = 'ext:table:ext-notice-inbox';
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 4, lg: 4, xl: 4 } as const;

const tableRef = ref<AtengTableInstance<NoticeInboxVO>>();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();
const { unreadCount, markOneNoticeRead, markAllInboxNoticesRead, hideOneInboxNotice } =
  useNoticeCenter();

const pagination = usePagination<NoticeInboxVO, NoticeInboxQuery>(
  params =>
    withDictPreload(['noticeType', 'noticeLevel', 'noticeTargetType'], () =>
      getNoticeInboxPage(params),
    ),
  {
    defaultSize: 10,
    defaultParams: {
      title: undefined,
      noticeType: undefined,
      level: undefined,
      isRead: undefined,
    },
  },
);

const detailDialogVisible = ref<boolean>(false);
const activeNoticeId = ref<string | undefined>(undefined);
const locallyReadIds = ref<Set<string>>(new Set());

function asInboxRow(row: unknown): NoticeInboxVO {
  return row as NoticeInboxVO;
}

function isRowRead(row: NoticeInboxVO): boolean {
  return row.isRead === 1 || locallyReadIds.value.has(row.id);
}

function handleOpenDetail(row: NoticeInboxVO): void {
  activeNoticeId.value = row.id;
  detailDialogVisible.value = true;
}

function handleDetailRead(id: string): void {
  locallyReadIds.value.add(id);
}

async function handleMarkRead(row: NoticeInboxVO): Promise<void> {
  if (isRowRead(row)) {
    return;
  }
  try {
    await markOneNoticeRead(row.id);
    locallyReadIds.value.add(row.id);
    ElMessage.success('已标记为已读');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '标记已读失败，请稍后重试'));
    }
  }
}

function handleMarkAllRead(): void {
  if (unreadCount.value <= 0) {
    return;
  }
  void runConfirmedAction({
    title: '全部已读确认',
    message: `确认将当前全部未读通知（${unreadCount.value} 条）标记为已读吗？`,
    confirmButtonText: '确认全部已读',
    successMessage: '已将全部通知标记为已读',
    errorFallback: '全部标记已读失败，请稍后重试',
    execute: () => markAllInboxNoticesRead(),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

function handleHideNotice(row: NoticeInboxVO): void {
  void runConfirmedAction({
    title: '移除通知确认',
    message: `确认从个人收件箱移除【${row.title}】吗？移除后仅对本人隐藏，不会改变原始阅读状态。`,
    confirmButtonText: '确认移除',
    successMessage: '已从个人收件箱移除该通知',
    errorFallback: '移除通知失败，请稍后重试',
    execute: () => hideOneInboxNotice(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <section data-testid="ext-notice-inbox-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无收件箱通知"
      search-empty-description="未检索到符合条件的通知"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="通知标题" prop="title">
            <el-input
              v-model="pagination.query.title"
              data-testid="notice-inbox-query-title"
              clearable
              placeholder="请输入通知标题"
            />
          </el-form-item>
          <el-form-item label="通知体裁" prop="noticeType">
            <AtengDictSelect
              v-model="pagination.query.noticeType"
              data-testid="notice-inbox-query-type"
              dict-code="noticeType"
              value-type="string"
              placeholder="全部体裁"
            />
          </el-form-item>
          <el-form-item label="重要程度" prop="level">
            <AtengDictSelect
              v-model="pagination.query.level"
              data-testid="notice-inbox-query-level"
              dict-code="noticeLevel"
              value-type="string"
              placeholder="全部级别"
            />
          </el-form-item>
          <el-form-item label="阅读状态" prop="isRead">
            <el-select
              v-model="pagination.query.isRead"
              data-testid="notice-inbox-query-read"
              clearable
              placeholder="全部状态"
            >
              <el-option label="未读" :value="0" />
              <el-option label="已读" :value="1" />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          data-testid="notice-inbox-read-all-btn"
          type="primary"
          :icon="Check"
          :disabled="unreadCount <= 0"
          @click="handleMarkAllRead"
        >
          全部已读{{ unreadCount > 0 ? ` (${unreadCount})` : '' }}
        </el-button>
      </template>

      <el-table-column prop="title" label="通知标题" min-width="260" show-overflow-tooltip>
        <template #default="{ row }">
          <button
            type="button"
            :data-testid="`notice-inbox-title-${asInboxRow(row).id}`"
            class="inline-flex max-w-full cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left hover:text-primary focus-visible:outline-none focus-visible:underline"
            @click="handleOpenDetail(asInboxRow(row))"
          >
            <span
              v-if="!isRowRead(asInboxRow(row))"
              aria-hidden="true"
              class="inline-block h-2 w-2 shrink-0 rounded-full bg-primary"
            />
            <span
              :class="[
                'truncate',
                !isRowRead(asInboxRow(row)) ? 'font-semibold text-ink' : 'text-ink-regular',
              ]"
            >
              {{ asInboxRow(row).title }}
            </span>
          </button>
        </template>
      </el-table-column>

      <el-table-column prop="noticeType" label="体裁" width="96" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeTypeMeta(asInboxRow(row).noticeType).tagType"
            :effect="resolveNoticeTypeMeta(asInboxRow(row).noticeType).effect"
          >
            {{ resolveNoticeTypeMeta(asInboxRow(row).noticeType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="level" label="重要程度" width="96" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeLevelMeta(asInboxRow(row).level).tagType"
            :effect="resolveNoticeLevelMeta(asInboxRow(row).level).effect"
          >
            {{ resolveNoticeLevelMeta(asInboxRow(row).level).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="targetType" label="投递范围" width="104" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveNoticeTargetTypeMeta(asInboxRow(row).targetType).tagType"
            :effect="resolveNoticeTargetTypeMeta(asInboxRow(row).targetType).effect"
          >
            {{ resolveNoticeTargetTypeMeta(asInboxRow(row).targetType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="isRead" label="阅读状态" width="96" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="!isRowRead(asInboxRow(row)) ? 'warning' : 'info'"
            effect="plain"
          >
            {{ !isRowRead(asInboxRow(row)) ? '未读' : '已读' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="publishTime" label="发布时间" width="172">
        <template #default="{ row }">
          <span class="tabular-nums">{{ asInboxRow(row).publishTime || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="196" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-notice-inbox-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              :data-testid="`notice-inbox-view-btn-${asInboxRow(row).id}`"
              type="primary"
              link
              size="small"
              :icon="View"
              @click="handleOpenDetail(asInboxRow(row))"
            >
              查看
            </el-button>
            <el-button
              v-if="!isRowRead(asInboxRow(row))"
              :data-testid="`notice-inbox-read-btn-${asInboxRow(row).id}`"
              type="primary"
              link
              size="small"
              :icon="Check"
              @click="handleMarkRead(asInboxRow(row))"
            >
              标为已读
            </el-button>
            <el-button
              :data-testid="`notice-inbox-hide-btn-${asInboxRow(row).id}`"
              type="danger"
              link
              size="small"
              :icon="Hide"
              @click="handleHideNotice(asInboxRow(row))"
            >
              移除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <NoticeInboxDetailDialog
      v-model="detailDialogVisible"
      :notice-id="activeNoticeId"
      @read="handleDetailRead"
    />
  </section>
</template>

<style scoped>
.ext-notice-inbox-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
