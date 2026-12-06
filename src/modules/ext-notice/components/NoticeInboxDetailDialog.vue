<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElButton, ElSkeleton, ElTag } from 'element-plus';
import { Right } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import FormErrorBanner from '@/components/FormErrorBanner.vue';
import { useDetailDialogState } from '@/composables/useDetailDialogState';
import { getNoticeInboxDetail, type NoticeInboxVO } from '../api/notice';
import { useNoticeCenter } from '../composables/useNoticeCenter';
import {
  canNavigateNoticeBizUrl,
  resolveNoticeLevelMeta,
  resolveNoticeTargetTypeMeta,
  resolveNoticeTypeMeta,
} from '../noticeHelper';

/**
 * 个人收件箱单条通知只读详情弹窗（640px）：
 * 打开时请求后端详情接口并自动标记为已读，采用纯文本 `white-space: pre-wrap` 渲染正文（零 HTML 注入），
 * 并对合法站内相对路径 `bizUrl` 提供快捷跳转入口。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticeInboxDetailDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 目标通知主键。 */
  noticeId?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'read', id: string): void;
  (e: 'navigated', path: string): void;
}>();

const router = useRouter();
const { applyLocalNoticeRead, refreshUnreadCount } = useNoticeCenter();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const { detailLoadFailed, detailReady, submitError, resetDialogState, runDetailLoad } =
  useDetailDialogState();
const detail = reactive<Partial<NoticeInboxVO>>({});

const hasLoadedDetail = computed<boolean>(() => Boolean(detail.id));
const typeMeta = computed(() => resolveNoticeTypeMeta(detail.noticeType));
const levelMeta = computed(() => resolveNoticeLevelMeta(detail.level));
const targetMeta = computed(() => resolveNoticeTargetTypeMeta(detail.targetType));
const safeBizUrl = computed<string | null>(() =>
  canNavigateNoticeBizUrl(detail.bizUrl) ? detail.bizUrl.trim() : null,
);

function clearDetailState(): void {
  resetDialogState();
  Object.keys(detail).forEach(key => {
    delete detail[key as keyof NoticeInboxVO];
  });
}

async function loadInboxDetail(): Promise<void> {
  clearDetailState();
  const targetId = props.noticeId?.trim();
  if (!targetId) {
    return;
  }
  await runDetailLoad({
    loader: () => getNoticeInboxDetail(targetId),
    onLoaded: data => {
      Object.assign(detail, data);
      applyLocalNoticeRead(data.id);
      void refreshUnreadCount();
      emit('read', data.id);
    },
    errorFallback: '加载通知详情失败，请关闭重试',
  });
}

async function handleNavigateBizUrl(): Promise<void> {
  const targetPath = safeBizUrl.value;
  if (!targetPath) {
    return;
  }
  visible.value = false;
  emit('navigated', targetPath);
  await router.push(targetPath);
}

watch(
  () => [props.modelValue, props.noticeId] as const,
  ([opened]) => {
    if (opened) {
      void loadInboxDetail();
    }
  },
  { immediate: true },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="通知详情"
    width="640px"
    :show-confirm="false"
    cancel-text="关闭"
    @closed="clearDetailState"
  >
    <div data-testid="notice-inbox-detail-body" class="flex flex-col gap-4">
      <FormErrorBanner :message="submitError" test-id="notice-inbox-detail-error" />

      <el-skeleton v-if="!detailReady && !detailLoadFailed" :rows="6" animated />

      <template v-else-if="detailReady && hasLoadedDetail">
        <div class="flex flex-col gap-2 border-b border-border pb-3">
          <div class="flex flex-wrap items-center gap-2">
            <el-tag size="small" :type="typeMeta.tagType" :effect="typeMeta.effect">
              {{ typeMeta.label }}
            </el-tag>
            <el-tag size="small" :type="levelMeta.tagType" :effect="levelMeta.effect">
              {{ levelMeta.label }}
            </el-tag>
            <el-tag size="small" :type="targetMeta.tagType" :effect="targetMeta.effect">
              {{ targetMeta.label }}
            </el-tag>
          </div>
          <h3 data-testid="notice-inbox-detail-title" class="m-0 text-base font-semibold text-ink">
            {{ detail.title }}
          </h3>
          <div class="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
            <span class="tabular-nums">发布时间：{{ detail.publishTime || '--' }}</span>
            <span v-if="detail.readTime" class="tabular-nums">
              已读时间：{{ detail.readTime }}
            </span>
          </div>
        </div>

        <pre
          data-testid="notice-inbox-detail-content"
          class="m-0 max-h-[400px] overflow-y-auto whitespace-pre-wrap break-words rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-4 font-sans text-[13px] leading-relaxed text-ink"
          >{{ detail.content || '' }}</pre
        >

        <div v-if="safeBizUrl" class="flex justify-end">
          <el-button
            data-testid="notice-inbox-detail-biz-btn"
            type="primary"
            plain
            :icon="Right"
            @click="handleNavigateBizUrl"
          >
            前往关联页面
          </el-button>
        </div>
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
