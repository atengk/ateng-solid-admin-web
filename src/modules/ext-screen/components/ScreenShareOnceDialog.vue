<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';
import { ElAlert, ElButton } from 'element-plus';
import { CopyDocument } from '@element-plus/icons-vue';
import { AtengDialog } from '@atengk/element-plus';
import { buildAbsoluteShareUrl, copyPlainText } from '../screenHelper';

/**
 * 投屏分享一次性明文链接安全展示弹窗：
 * 禁止遮罩点击或 Esc 误关闭；确认、关闭或卸载时立即触发 cleared 事件清空父级内存明文。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenShareOnceDialog' });

export interface OneTimeShareUrlPayload {
  shareName: string;
  shareToken: string;
  sharePath: string;
  passcodeRequired: boolean;
  expireTime?: string | null;
}

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 一次性投屏分享链接明文载荷（关闭后由父级置空）。 */
  payload: OneTimeShareUrlPayload | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'cleared'): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const fullShareUrl = computed<string>(() =>
  props.payload ? buildAbsoluteShareUrl(props.payload.sharePath) : '',
);

function clearFromMemory(): void {
  if (props.payload !== null) {
    emit('cleared');
  }
}

async function handleCopyUrl(): Promise<void> {
  if (!fullShareUrl.value) {
    return;
  }
  await copyPlainText(fullShareUrl.value, '已复制完整投屏访问链接');
}

function handleConfirmClose(): void {
  clearFromMemory();
  emit('update:modelValue', false);
}

function handleClosed(): void {
  clearFromMemory();
}

watch(
  () => props.modelValue,
  opened => {
    if (!opened) {
      clearFromMemory();
    }
  },
);

onBeforeUnmount(() => {
  clearFromMemory();
});
</script>

<template>
  <AtengDialog
    v-model="visible"
    title="投屏分享链接已生成"
    width="540px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-fullscreen="false"
    :show-cancel="false"
    :destroy-on-close="true"
    @closed="handleClosed"
  >
    <div v-if="payload" data-testid="screen-share-once-dialog" class="flex flex-col gap-3">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="完整投屏链接仅在此刻展示一次，关闭弹窗后服务端与页面均不可再次找回；如遗失请撤销后重新创建。"
      />

      <div
        class="flex flex-col gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-3.5 text-[13px]"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">分享名称</span>
          <span class="font-medium text-ink">{{ payload.shareName }}</span>
        </div>

        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">访问保护</span>
          <span class="text-ink">
            {{ payload.passcodeRequired ? '需口令解锁' : '免口令直达投屏' }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">有效期</span>
          <span class="tabular-nums text-ink">{{ payload.expireTime || '永久有效' }}</span>
        </div>

        <div class="flex flex-col gap-1.5 pt-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-ink-secondary">完整投屏链接</span>
            <el-button
              data-testid="screen-share-once-copy-btn"
              type="primary"
              plain
              size="small"
              :icon="CopyDocument"
              @click="handleCopyUrl"
            >
              复制链接
            </el-button>
          </div>
          <code
            data-testid="screen-share-once-url"
            class="block rounded-[var(--solid-radius-sm)] border border-border bg-surface px-3 py-2 font-mono-data text-xs leading-relaxed break-all select-all text-ink"
          >{{ fullShareUrl }}</code>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button
        data-testid="screen-share-once-confirm-btn"
        type="primary"
        @click="handleConfirmClose"
      >
        我已复制并妥善保存
      </el-button>
    </template>
  </AtengDialog>
</template>

<style scoped></style>
