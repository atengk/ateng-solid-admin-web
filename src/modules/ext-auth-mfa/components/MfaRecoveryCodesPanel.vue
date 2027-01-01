<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { ElButton, ElIcon } from 'element-plus';
import { Check, CopyDocument, Download, WarningFilled } from '@element-plus/icons-vue';
import { copyTextToClipboard, downloadRecoveryCodesTxt } from '../api';

/**
 * 一次性应急恢复码安全备份与确认面板（8 组等宽恢复码、一键复制全部、下载 .txt 与显式确认门禁）。
 *
 * @author Ateng
 * @since 2026-12-11
 */
defineOptions({ name: 'MfaRecoveryCodesPanel' });

const FEEDBACK_DURATION_MS = 2_000;

const props = withDefaults(
  defineProps<{
    /**
     * 服务端一次性颁发的明文应急恢复码列表
     */
    codes: readonly string[];
    /**
     * 可选账号/认证标签（写入下载文件名与备份文件头）
     */
    accountLabel?: string;
    /**
     * 底部确认进入按钮文案
     */
    confirmButtonText?: string;
    /**
     * 确认按钮加载态（防止跳转期间重复点击）
     */
    confirmLoading?: boolean;
  }>(),
  {
    accountLabel: '',
    confirmButtonText: '我已妥善保存，进入工作台',
    confirmLoading: false,
  },
);

const emit = defineEmits<{
  /**
   * 用户明确确认已妥善备份恢复码并继续下一步
   */
  (e: 'confirm'): void;
}>();

const copyState = ref<'idle' | 'copied' | 'failed'>('idle');
const copyStatusText = ref<string>('');
const downloadHint = ref<string>('');
let copyFeedbackTimer: ReturnType<typeof setTimeout> | undefined;
let lastFeedbackSequence = 0;

function clearFeedbackTimer(): void {
  if (copyFeedbackTimer !== undefined) {
    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = undefined;
  }
}

function showCopyStatus(ok: boolean): void {
  clearFeedbackTimer();
  copyState.value = ok ? 'copied' : 'failed';
  // VoiceOver 对相同文本重复播报会静默跳过，交替附加不发声字符保证连续点击仍可感知
  lastFeedbackSequence += 1;
  const baseText = ok ? '已复制全部恢复码' : '复制失败，请手动下载备份';
  copyStatusText.value = lastFeedbackSequence % 2 === 0 ? `${baseText}\u00A0` : baseText;
  copyFeedbackTimer = setTimeout(() => {
    copyState.value = 'idle';
    copyStatusText.value = '';
  }, FEEDBACK_DURATION_MS);
}

async function handleCopyAll(): Promise<void> {
  const joined = props.codes.join('\n');
  const ok = await copyTextToClipboard(joined);
  showCopyStatus(ok);
}

function handleDownload(): void {
  const ok = downloadRecoveryCodesTxt(props.codes, props.accountLabel);
  downloadHint.value = ok ? '恢复码文本文件已开始下载' : '当前浏览器不支持自动下载，请点击“复制全部”保存';
}

function handleConfirm(): void {
  if (props.confirmLoading) {
    return;
  }
  emit('confirm');
}

onBeforeUnmount(() => {
  clearFeedbackTimer();
});
</script>

<template>
  <div
    data-testid="mfa-recovery-codes-panel"
    class="flex flex-col gap-4 rounded-[var(--solid-radius-lg)] border border-border bg-surface p-5"
  >
    <div
      role="status"
      class="flex items-start gap-2.5 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2.5 text-xs leading-relaxed text-[var(--solid-warning)]"
    >
      <el-icon :size="15" class="mt-0.5 shrink-0"><WarningFilled /></el-icon>
      <div>
        <div class="font-semibold">请立即保存您的应急恢复码（仅展示这一次）</div>
        <p class="mt-0.5 mb-0 opacity-90">
          当手机认证器丢失或无法读取动态口令时，可使用以下单次恢复码应急登录。离开本页面后系统将不再显示明文。
        </p>
      </div>
    </div>

    <div
      class="grid grid-cols-2 gap-2 rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] p-3"
    >
      <div
        v-for="(code, index) in codes"
        :key="`${index}-${code}`"
        class="flex items-center gap-2 rounded-[var(--solid-radius-sm)] border border-border-subtle bg-surface px-2.5 py-1.5 text-[13px] font-medium text-ink"
      >
        <span class="tabular-nums text-[11px] text-ink-muted">
          {{ String(index + 1).padStart(2, '0') }}.
        </span>
        <code class="font-mono-data tabular-nums tracking-wider select-all">{{ code }}</code>
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <el-button
          data-testid="mfa-recovery-copy-btn"
          native-type="button"
          size="default"
          plain
          :icon="copyState === 'copied' ? Check : CopyDocument"
          @click="handleCopyAll"
        >
          {{ copyState === 'copied' ? '已复制' : '复制全部' }}
        </el-button>

        <el-button
          data-testid="mfa-recovery-download-btn"
          native-type="button"
          size="default"
          plain
          :icon="Download"
          @click="handleDownload"
        >
          下载备份 (.txt)
        </el-button>
      </div>

      <span
        role="status"
        aria-live="polite"
        class="text-xs"
        :class="copyState === 'failed' ? 'text-danger' : 'text-success'"
      >
        {{ copyStatusText || downloadHint }}
      </span>
    </div>

    <el-button
      data-testid="mfa-recovery-confirm-enter-btn"
      type="primary"
      size="large"
      native-type="button"
      class="w-full"
      :loading="confirmLoading"
      @click="handleConfirm"
    >
      {{ confirmButtonText }}
    </el-button>
  </div>
</template>
