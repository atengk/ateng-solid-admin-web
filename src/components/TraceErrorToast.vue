<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

/**
 * 服务端异常全局提示内容组件（Native 端）：
 * 以等宽徽章分离展示 TraceId，并提供带“已复制”状态反馈的一键复制交互。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'TraceErrorToast' });

const props = defineProps<{
  /** 对用户展示的友好异常提示文案。 */
  message: string;
  /** 服务端响应携带的链路追踪标识。 */
  traceId: string;
}>();

const COPY_FEEDBACK_MS = 1800;

const copied = ref(false);
let resetTimer: ReturnType<typeof setTimeout> | undefined;

function clearResetTimer(): void {
  if (resetTimer !== undefined) {
    clearTimeout(resetTimer);
    resetTimer = undefined;
  }
}

function writeClipboardFallback(text: string): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

async function handleCopyTraceId(): Promise<void> {
  let success = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(props.traceId);
      success = true;
    } catch {
      success = writeClipboardFallback(props.traceId);
    }
  } else {
    success = writeClipboardFallback(props.traceId);
  }

  if (!success) {
    return;
  }
  copied.value = true;
  clearResetTimer();
  resetTimer = setTimeout(() => {
    copied.value = false;
    resetTimer = undefined;
  }, COPY_FEEDBACK_MS);
}

onBeforeUnmount(() => {
  clearResetTimer();
});
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-2 text-[13px] leading-5">
    <span class="font-medium">{{ props.message }}</span>
    <span
      class="inline-flex items-center gap-1 rounded border border-[var(--el-color-error-light-7)] bg-[var(--el-bg-color)]/80 px-1.5 py-0.5 font-mono text-xs text-[var(--el-text-color-regular)] select-all"
    >
      <span class="text-[var(--el-text-color-secondary)] select-none">TraceId</span>
      <span>{{ props.traceId }}</span>
    </span>
    <button
      type="button"
      data-testid="trace-error-copy-btn"
      class="inline-flex cursor-pointer items-center rounded border px-2 py-0.5 text-xs font-medium transition-colors"
      :class="
        copied
          ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          : 'border-[var(--el-color-error-light-5)] bg-[var(--el-bg-color)] text-[var(--el-color-error)] hover:bg-[var(--el-color-error)] hover:text-white'
      "
      @click.stop="handleCopyTraceId"
    >
      {{ copied ? '已复制' : '复制 TraceId' }}
    </button>
  </span>
</template>
