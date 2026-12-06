<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { ElAlert, ElButton, ElSkeleton, ElTag } from 'element-plus';
import { DataAnalysis } from '@element-plus/icons-vue';
import {
  AtengDescriptions,
  AtengDrawer,
  type DescriptionsItemConfig,
} from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { withDictPreload } from '@/utils/dict';
import { getExtNoticeDetail, type ExtNoticeVO } from '../api/notice';
import {
  canViewReceiptsNotice,
  formatNoticeReadSummary,
  resolveNoticeLevelMeta,
  resolveNoticeStatusMeta,
  resolveNoticeTargetTypeMeta,
  resolveNoticeTypeMeta,
} from '../noticeHelper';

/**
 * 管理端通知只读详情抽屉（720px）：
 * 展示完整元数据、定向目标名称回显、退回草稿失败原因、`white-space: pre-wrap` 纯文本正文与回执明细入口。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticeManageDetailDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标通知主键。 */
  noticeId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'view-receipts', notice: ExtNoticeVO): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const { detailLoadFailed, detailReady, submitError, resetDialogState, runDetailLoad } =
  useDetailDialogState();
const detail = reactive<Partial<ExtNoticeVO>>({});

const hasLoadedDetail = computed<boolean>(() => Boolean(detail.id));
const showReceiptsBtn = computed<boolean>(() => canViewReceiptsNotice(detail.status));

const detailItems: DescriptionsItemConfig<Partial<ExtNoticeVO>>[] = [
  { prop: 'id', label: '通知 ID', className: 'font-mono-data' },
  { prop: 'title', label: '通知标题' },
  { prop: 'noticeType', label: '通知体裁' },
  { prop: 'level', label: '重要程度' },
  { prop: 'status', label: '状态' },
  { prop: 'targetType', label: '投递范围' },
  {
    prop: 'readCount',
    label: '已读统计',
    className: 'tabular-nums',
    formatter: () =>
      detail.id
        ? formatNoticeReadSummary({
            status: detail.status ?? 'DRAFT',
            targetType: detail.targetType ?? 'ALL',
            readCount: detail.readCount ?? 0,
            snapshotRecipientCount: detail.snapshotRecipientCount ?? 0,
          })
        : '--',
  },
  { prop: 'publishUserName', label: '发布人', emptyText: '--' },
  { prop: 'publishTime', label: '发布时间', className: 'tabular-nums', emptyText: '--' },
  { prop: 'revokeTime', label: '撤回时间', className: 'tabular-nums', emptyText: '--' },
  { prop: 'bizUrl', label: '站内跳转路径', span: 2, className: 'font-mono-data', emptyText: '--' },
  { prop: 'createTime', label: '创建时间', className: 'tabular-nums' },
  { prop: 'updateTime', label: '更新时间', className: 'tabular-nums' },
];

function clearDetailState(): void {
  resetDialogState();
  Object.keys(detail).forEach(key => {
    delete detail[key as keyof ExtNoticeVO];
  });
}

async function loadDetail(): Promise<void> {
  clearDetailState();
  const targetId = props.noticeId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () =>
      withDictPreload(['noticeType', 'noticeLevel', 'noticeStatus', 'noticeTargetType'], () =>
        getExtNoticeDetail(targetId),
      ),
    onLoaded: data => {
      Object.assign(detail, data);
    },
    errorFallback: '加载通知详情失败，请关闭重试',
  });
}

function handleViewReceipts(): void {
  if (!detail.id) {
    return;
  }
  emit('view-receipts', { ...(detail as ExtNoticeVO) });
}

watch(
  () => [props.modelValue, props.noticeId] as const,
  ([opened]) => {
    if (opened) {
      void loadDetail();
    }
  },
);
</script>

<template>
  <AtengDrawer
    v-model="visible"
    title="通知详情"
    size="720px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="clearDetailState"
  >
    <div data-testid="notice-manage-detail-body" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="notice-manage-detail-error" />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="8" animated />

      <template v-else-if="detailReady && hasLoadedDetail">
        <el-alert
          v-if="detail.failReason"
          data-testid="notice-manage-detail-fail-reason"
          type="warning"
          show-icon
          :closable="false"
          :title="`定时发送异常退回原因：${detail.failReason}`"
        />

        <div v-if="showReceiptsBtn" class="flex items-center justify-end">
          <el-button
            data-testid="notice-manage-detail-receipts-btn"
            type="primary"
            plain
            size="small"
            :icon="DataAnalysis"
            @click="handleViewReceipts"
          >
            查看阅读回执明细
          </el-button>
        </div>

        <AtengDescriptions
          :data="detail"
          :items="detailItems"
          :column="2"
          border
          empty-text="--"
        >
          <template #noticeType="{ value }">
            <el-tag
              size="small"
              :type="resolveNoticeTypeMeta(String(value ?? '')).tagType"
              :effect="resolveNoticeTypeMeta(String(value ?? '')).effect"
            >
              {{ resolveNoticeTypeMeta(String(value ?? '')).label }}
            </el-tag>
          </template>
          <template #level="{ value }">
            <el-tag
              size="small"
              :type="resolveNoticeLevelMeta(String(value ?? '')).tagType"
              :effect="resolveNoticeLevelMeta(String(value ?? '')).effect"
            >
              {{ resolveNoticeLevelMeta(String(value ?? '')).label }}
            </el-tag>
          </template>
          <template #status="{ value }">
            <el-tag
              size="small"
              :type="resolveNoticeStatusMeta(String(value ?? '')).tagType"
              :effect="resolveNoticeStatusMeta(String(value ?? '')).effect"
            >
              {{ resolveNoticeStatusMeta(String(value ?? '')).label }}
            </el-tag>
          </template>
          <template #targetType="{ value }">
            <el-tag
              size="small"
              :type="resolveNoticeTargetTypeMeta(String(value ?? '')).tagType"
              :effect="resolveNoticeTargetTypeMeta(String(value ?? '')).effect"
            >
              {{ resolveNoticeTargetTypeMeta(String(value ?? '')).label }}
            </el-tag>
          </template>
        </AtengDescriptions>

        <div
          v-if="detail.targetType !== 'ALL' && detail.targetNames && detail.targetNames.length > 0"
          class="flex flex-col gap-2"
        >
          <div class="text-xs font-medium text-ink-secondary">定向接收目标</div>
          <div class="flex flex-wrap gap-1.5">
            <el-tag
              v-for="(targetName, idx) in detail.targetNames"
              :key="`${targetName}-${idx}`"
              size="small"
              effect="plain"
            >
              {{ targetName }}
            </el-tag>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <div class="text-xs font-medium text-ink-secondary">通知正文（纯文本）</div>
          <pre
            data-testid="notice-manage-detail-content"
            class="m-0 max-h-[380px] overflow-y-auto whitespace-pre-wrap break-words rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4 font-sans text-[13px] leading-relaxed text-ink"
            >{{ detail.content || '' }}</pre
          >
        </div>
      </template>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
