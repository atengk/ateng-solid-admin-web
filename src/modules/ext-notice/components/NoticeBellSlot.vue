<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElBadge, ElButton, ElDrawer, ElEmpty, ElIcon, ElMessage, ElSkeleton, ElTag } from 'element-plus';
import { Bell, Check, Right } from '@element-plus/icons-vue';
import type { SolidSlotContext } from '@/extensions/types';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { useNoticeCenter } from '../composables/useNoticeCenter';
import { resolveNoticeLevelMeta, resolveNoticeTypeMeta } from '../noticeHelper';
import NoticeInboxDetailDialog from './NoticeInboxDetailDialog.vue';

/**
 * 顶栏 `header-right` 通知铃铛插槽与最近 8 条通知抽屉：
 * 订阅模块级会话作用域 SSE 单例状态（组件在切租户瞬间卸载重建时绝不切断底层连接）。
 *
 * @author Ateng
 * @since 2026-12-05
 */
defineOptions({ name: 'NoticeBellSlot' });

defineProps<{
  /** 由核心插槽宿主透传的只读能力上下文。 */
  context?: SolidSlotContext;
}>();

const router = useRouter();
const {
  unreadCount,
  recentItems,
  recentLoading,
  refreshUnreadCount,
  refreshRecentNotices,
  markAllInboxNoticesRead,
} = useNoticeCenter();

const drawerVisible = ref<boolean>(false);
const markingAllRead = ref<boolean>(false);
const detailDialogVisible = ref<boolean>(false);
const activeNoticeId = ref<string | undefined>(undefined);

const bellAriaLabel = computed<string>(() =>
  unreadCount.value > 0 ? `站内通知，当前有 ${unreadCount.value} 条未读消息` : '站内通知',
);

function handleToggleDrawer(): void {
  drawerVisible.value = !drawerVisible.value;
}

function handleOpenDetail(id: string): void {
  activeNoticeId.value = id;
  detailDialogVisible.value = true;
}

async function handleMarkAllRead(): Promise<void> {
  if (unreadCount.value <= 0 || markingAllRead.value) {
    return;
  }
  markingAllRead.value = true;
  try {
    await markAllInboxNoticesRead();
    ElMessage.success('已将全部可见通知标记为已读');
    await refreshRecentNotices();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '全部标记已读失败，请稍后重试'));
    }
  } finally {
    markingAllRead.value = false;
  }
}

async function handleNavigateInbox(): Promise<void> {
  drawerVisible.value = false;
  await router.push('/ext/notice/inbox');
}

function handleDetailNavigated(): void {
  drawerVisible.value = false;
}

watch(drawerVisible, opened => {
  if (opened) {
    void refreshRecentNotices();
    void refreshUnreadCount();
  }
});
</script>

<template>
  <div class="inline-flex items-center">
    <button
      type="button"
      data-testid="notice-bell-trigger"
      :aria-label="bellAriaLabel"
      title="站内通知"
      class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--solid-radius-md)] border border-transparent bg-transparent text-ink-regular transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]"
      @click="handleToggleDrawer"
    >
      <el-badge
        data-testid="notice-bell-badge"
        :value="unreadCount"
        :max="99"
        :hidden="unreadCount <= 0"
      >
        <el-icon :size="16"><Bell /></el-icon>
      </el-badge>
    </button>

    <el-drawer
      v-model="drawerVisible"
      title="站内通知"
      direction="rtl"
      size="min(420px, 100vw)"
      append-to-body
    >
      <template #header>
        <div class="flex items-center justify-between gap-2 pr-2">
          <div class="flex items-center gap-2">
            <span class="text-base font-semibold text-ink">站内通知</span>
            <el-tag
              v-if="unreadCount > 0"
              data-testid="notice-bell-drawer-unread"
              size="small"
              type="primary"
              class="tabular-nums"
            >
              未读 {{ unreadCount }}
            </el-tag>
          </div>
          <el-button
            data-testid="notice-bell-read-all-btn"
            type="primary"
            link
            size="small"
            :icon="Check"
            :loading="markingAllRead"
            :disabled="unreadCount <= 0"
            @click="handleMarkAllRead"
          >
            全部已读
          </el-button>
        </div>
      </template>

      <div data-testid="notice-bell-drawer-body" class="flex flex-col gap-2.5">
        <el-skeleton v-if="recentLoading && recentItems.length === 0" :rows="6" animated />

        <el-empty
          v-else-if="recentItems.length === 0"
          description="暂无最近通知"
          :image-size="64"
        >
          <el-button type="primary" plain size="small" @click="handleNavigateInbox">
            进入个人收件箱
          </el-button>
        </el-empty>

        <button
          v-for="item in recentItems"
          v-else
          :key="item.id"
          type="button"
          :data-testid="`notice-bell-item-${item.id}`"
          :class="[
            'flex w-full cursor-pointer flex-col gap-1.5 rounded-[var(--solid-radius-md)] border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]',
            item.isRead === 0
              ? 'border-primary/30 bg-primary-soft/50 hover:border-primary'
              : 'border-border bg-surface hover:bg-surface-subtle',
          ]"
          @click="handleOpenDetail(item.id)"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span
                v-if="item.isRead === 0"
                aria-hidden="true"
                class="inline-block h-2 w-2 shrink-0 rounded-full bg-primary"
              />
              <el-tag
                size="small"
                :type="resolveNoticeTypeMeta(item.noticeType).tagType"
                :effect="resolveNoticeTypeMeta(item.noticeType).effect"
              >
                {{ resolveNoticeTypeMeta(item.noticeType).label }}
              </el-tag>
              <el-tag
                v-if="item.level !== 'NORMAL'"
                size="small"
                :effect="resolveNoticeLevelMeta(item.level).effect"
                :type="resolveNoticeLevelMeta(item.level).tagType"
              >
                {{ resolveNoticeLevelMeta(item.level).label }}
              </el-tag>
            </div>
            <span class="tabular-nums text-[11px] text-ink-muted">
              {{ item.publishTime || '--' }}
            </span>
          </div>
          <div
            :class="[
              'line-clamp-2 text-[13px] leading-snug',
              item.isRead === 0 ? 'font-semibold text-ink' : 'font-normal text-ink-regular',
            ]"
          >
            {{ item.title }}
          </div>
        </button>
      </div>

      <template #footer>
        <div class="flex items-center justify-between border-t border-border pt-3">
          <span class="text-xs text-ink-muted">仅展示最近 8 条可见通知</span>
          <el-button
            data-testid="notice-bell-view-all-btn"
            type="primary"
            plain
            size="small"
            :icon="Right"
            @click="handleNavigateInbox"
          >
            查看全部通知
          </el-button>
        </div>
      </template>
    </el-drawer>

    <NoticeInboxDetailDialog
      v-model="detailDialogVisible"
      :notice-id="activeNoticeId"
      @navigated="handleDetailNavigated"
    />
  </div>
</template>

<style scoped></style>
