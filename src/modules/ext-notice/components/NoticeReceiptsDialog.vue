<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ElAlert,
  ElFormItem,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import {
  AtengDialog,
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { createPageResult } from '@atengk/core';
import {
  getExtNoticeReceiptsPage,
  type ExtNoticeVO,
  type NoticeReceiptQuery,
  type NoticeReceiptVO,
} from '../api/notice';
import { formatNoticeReadSummary } from '../noticeHelper';

/**
 * 通知阅读回执明细弹窗（760px）：
 * 定向投递展示全部接收人及已读/未读筛选；全员零扇出公告仅展示已读人员明细并隐藏未读筛选。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticeReceiptsDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标通知记录。 */
  notice: ExtNoticeVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const tableRef = ref<AtengTableInstance<NoticeReceiptVO>>();
const isAllBroadcast = computed<boolean>(() => props.notice?.targetType === 'ALL');

const pagination = usePagination<NoticeReceiptVO, NoticeReceiptQuery>(
  async params => {
    const noticeId = props.notice?.id;
    if (!noticeId) {
      return createPageResult([], 0);
    }
    return getExtNoticeReceiptsPage(noticeId, params);
  },
  {
    manual: true,
    defaultSize: 10,
    defaultParams: {
      isRead: undefined,
    },
  },
);

function asReceiptRow(row: unknown): NoticeReceiptVO {
  return row as NoticeReceiptVO;
}

watch(
  () => [props.modelValue, props.notice?.id] as const,
  ([opened, noticeId]) => {
    if (opened && noticeId) {
      pagination.query.isRead = isAllBroadcast.value ? 1 : undefined;
      void pagination.refresh();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="阅读回执明细"
    width="760px"
    :show-confirm="false"
    cancel-text="关闭"
  >
    <div data-testid="notice-receipts-body" class="flex flex-col gap-3">
      <div
        v-if="notice"
        class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2 text-[13px]"
      >
        <span class="font-medium text-ink">{{ notice.title }}</span>
        <span class="tabular-nums text-xs text-ink-secondary">
          已读统计：{{ formatNoticeReadSummary(notice) }}
        </span>
      </div>

      <el-alert
        v-if="isAllBroadcast"
        data-testid="notice-receipts-all-hint"
        type="info"
        show-icon
        :closable="false"
        title="全员零扇出公告仅在员工阅读或隐藏时惰性落库回执，此处分页展示已读人员记录。"
      />

      <AtengTable
        ref="tableRef"
        :pagination="pagination"
        row-key="id"
        :auto-height="false"
        empty-description="暂无回执记录"
        search-empty-description="未检索到匹配的回执记录"
      >
        <template v-if="!isAllBroadcast" #query>
          <AtengQueryForm :model="pagination.query" :cols="{ xs: 1, sm: 2, md: 3, lg: 3, xl: 3 }">
            <el-form-item label="阅读状态" prop="isRead">
              <el-select
                v-model="pagination.query.isRead"
                data-testid="notice-receipts-query-read"
                clearable
                placeholder="全部状态"
              >
                <el-option label="未读" :value="0" />
                <el-option label="已读" :value="1" />
              </el-select>
            </el-form-item>
          </AtengQueryForm>
        </template>

        <el-table-column prop="nickname" label="姓名" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-medium text-ink">{{ asReceiptRow(row).nickname || '--' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="username" label="账号" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="font-mono-data text-ink-secondary">
              {{ asReceiptRow(row).username || asReceiptRow(row).userId }}
            </span>
          </template>
        </el-table-column>

        <el-table-column prop="deptName" label="所属部门" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ asReceiptRow(row).deptName || '--' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="isRead" label="阅读状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="asReceiptRow(row).isRead === 1 ? 'success' : 'warning'"
              effect="plain"
            >
              {{ asReceiptRow(row).isRead === 1 ? '已读' : '未读' }}
            </el-tag>
          </template>
        </el-table-column>

        <el-table-column prop="readTime" label="首次已读时间" width="164">
          <template #default="{ row }">
            <span class="tabular-nums">{{ asReceiptRow(row).readTime || '--' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="isHidden" label="收件箱状态" width="96" align="center">
          <template #default="{ row }">
            <span class="text-xs text-ink-secondary">
              {{ asReceiptRow(row).isHidden === 1 ? '已移除' : '正常' }}
            </span>
          </template>
        </el-table-column>
      </AtengTable>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
