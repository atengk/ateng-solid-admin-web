<script setup lang="ts">
/**
 * 实时数据大屏全屏进入态深色驾驶舱骨架占位组件（Native 端）：
 * 匹配运行态与投屏态 `#060d1a` 深色舞台底色与三段式看板栅格结构，替代白底文本骨架。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'ScreenLoadingSkeleton' });

withDefaults(
  defineProps<{
    /** 加载提示文案。 */
    hint?: string;
  }>(),
  {
    hint: '正在装载实时大屏视图...',
  },
);
</script>

<template>
  <div
    aria-busy="true"
    aria-live="polite"
    class="screen-loading-backdrop box-border flex h-screen w-screen flex-col gap-4 overflow-hidden p-5 text-slate-300"
    data-testid="screen-loading-skeleton"
  >
    <div
      class="flex h-14 shrink-0 items-center justify-between rounded-xl border border-slate-700/35 bg-slate-900/65 px-5"
    >
      <div class="flex items-center gap-3">
        <span class="h-5 w-44 animate-pulse rounded bg-slate-700/45" />
        <span class="h-5 w-16 animate-pulse rounded-full bg-sky-500/15" />
      </div>
      <div class="flex items-center gap-2.5 text-xs text-slate-400">
        <span class="inline-flex h-2 w-2 animate-ping rounded-full bg-sky-400/75" />
        <span>{{ hint }}</span>
      </div>
    </div>

    <div class="grid shrink-0 grid-cols-2 gap-4 md:grid-cols-4">
      <div
        v-for="idx in 4"
        :key="`kpi-${idx}`"
        class="flex h-28 flex-col justify-between rounded-xl border border-slate-700/30 bg-slate-900/55 p-4"
      >
        <div class="h-3.5 w-24 animate-pulse rounded bg-slate-700/40" />
        <div class="h-8 w-32 animate-pulse rounded bg-slate-700/50" />
        <div class="h-2.5 w-20 animate-pulse rounded bg-slate-800/70" />
      </div>
    </div>

    <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-2">
      <div
        v-for="idx in 2"
        :key="`mid-${idx}`"
        class="flex flex-col justify-between rounded-xl border border-slate-700/30 bg-slate-900/55 p-4"
      >
        <div class="h-3.5 w-32 animate-pulse rounded bg-slate-700/40" />
        <div class="my-3 flex-1 animate-pulse rounded-lg bg-slate-800/40" />
      </div>
    </div>

    <div class="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-3">
      <div
        v-for="idx in 3"
        :key="`bot-${idx}`"
        class="flex flex-col justify-between rounded-xl border border-slate-700/30 bg-slate-900/55 p-4"
      >
        <div class="h-3.5 w-28 animate-pulse rounded bg-slate-700/40" />
        <div class="my-3 flex-1 animate-pulse rounded-lg bg-slate-800/40" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.screen-loading-backdrop {
  background:
    radial-gradient(circle at 20% 0%, rgba(56, 189, 248, 0.12), transparent 45%),
    radial-gradient(circle at 80% 100%, rgba(16, 185, 129, 0.08), transparent 45%),
    #060d1a;
}
</style>
