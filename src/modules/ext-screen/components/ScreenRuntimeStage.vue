<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  AtengGridReadonlyRenderer,
  AtengScaleBox,
  type GridLayoutItem,
} from '@atengk/grid-layout-vue/readonly';
import { ElButton, ElEmpty, ElIcon } from 'element-plus';
import { FullScreen, Refresh } from '@element-plus/icons-vue';
import type {
  ScreenSchema,
  ScreenWidgetConfig,
  ScreenWidgetData,
  ScreenWidgetMetricResultVO,
} from '../api/types';
import type { ScreenLiveConnectionState } from '../composables/useScreenLiveStream';
import { formatScreenTimestamp } from '../screenHelper';
import ScreenWidgetCard from './ScreenWidgetCard.vue';

/**
 * 大屏零 gridstack 全屏运行态舞台组件（基于 @atengk/grid-layout-vue/readonly 与 AtengScaleBox）。
 * 按画布主题显式隔离明暗 color-scheme 与前背景色，提供实时状态徽标与单屏全屏控制。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenRuntimeStage' });

const props = withDefaults(
  defineProps<{
    /** 大屏名称。 */
    screenName: string;
    /** 标准化后的画布 Schema v1。 */
    schema: ScreenSchema;
    /** 各卡片最新指标数据字典（键为 widget.id）。 */
    metricsMap: Readonly<Record<string, ScreenWidgetMetricResultVO>>;
    /** 实时传输连接状态。 */
    connectionState: ScreenLiveConnectionState;
    /** 最近一次数据更新时间。 */
    lastUpdatedAt?: string;
    /** 首帧数据是否仍在加载中。 */
    snapshotLoading?: boolean;
    /** 运行视角标签（如“草稿预览” / “线上运行”）。 */
    modeBadge?: string;
    /** 是否展示手动刷新与浏览器全屏按钮。 */
    showControls?: boolean;
  }>(),
  {
    lastUpdatedAt: '',
    snapshotLoading: false,
    modeBadge: '',
    showControls: true,
  },
);

const emit = defineEmits<{
  (e: 'refresh'): void;
}>();

const stageRootRef = ref<HTMLElement | null>(null);

const canvas = computed(() => props.schema.canvas);
const isLightTheme = computed(() => canvas.value.theme === 'ateng-light');

const layoutItems = computed<GridLayoutItem<ScreenWidgetData>[]>(() =>
  props.schema.widgets.map(widget => ({ ...widget })),
);

const statusBadgeMeta = computed(() => {
  switch (props.connectionState) {
    case 'live':
      return { label: 'WS 实时推流', tone: 'live' };
    case 'polling':
      return { label: '轮询刷新中', tone: 'polling' };
    case 'reconnecting':
      return { label: '重连降级轮询', tone: 'warn' };
    case 'connecting':
      return { label: '正在建连...', tone: 'connecting' };
    case 'unavailable':
    case 'stopped':
      return { label: '连接已停止', tone: 'stopped' };
    default:
      return { label: '就绪', tone: 'connecting' };
  }
});

async function toggleNativeFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !stageRootRef.value) {
    return;
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (stageRootRef.value.requestFullscreen) {
      await stageRootRef.value.requestFullscreen();
    }
  } catch {
    // 浏览器环境受限或未触发手势时静默忽略
  }
}
</script>

<template>
  <section
    ref="stageRootRef"
    data-testid="screen-runtime-stage"
    class="screen-runtime-stage relative flex h-screen w-screen flex-col overflow-hidden"
    :class="isLightTheme ? 'screen-runtime-stage--light' : 'screen-runtime-stage--dark'"
    :style="{ backgroundColor: canvas.backgroundColor }"
  >
    <AtengScaleBox
      data-testid="screen-runtime-scale-box"
      :width="canvas.width"
      :height="canvas.height"
      :mode="canvas.scaleMode"
      :background="canvas.backgroundColor"
    >
      <div class="flex h-full w-full flex-col px-5 py-4 box-border">
        <header
          v-if="canvas.showHeader !== false"
          class="box-border mb-3 flex shrink-0 items-center justify-between gap-4 rounded-xl border px-5 py-3 backdrop-blur-md"
          :class="isLightTheme ? 'screen-header--light' : 'screen-header--dark'"
        >
          <div class="flex min-w-0 flex-col gap-0.5">
            <div class="flex items-center gap-2.5">
              <h1 class="m-0 truncate text-xl font-bold tracking-tight">
                {{ screenName }}
              </h1>
              <span
                v-if="modeBadge"
                class="rounded px-2 py-0.5 text-xs font-medium screen-mode-pill"
              >
                {{ modeBadge }}
              </span>
            </div>
            <p v-if="canvas.subtitle" class="m-0 truncate text-xs screen-header-subtext">
              {{ canvas.subtitle }}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-3">
            <span
              v-if="lastUpdatedAt"
              class="font-mono-data text-xs screen-header-subtext"
              :title="lastUpdatedAt"
            >
              更新于 {{ formatScreenTimestamp(lastUpdatedAt) }}
            </span>

            <span
              data-testid="screen-ws-status-badge"
              class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium"
              :class="`screen-ws-badge--${statusBadgeMeta.tone}`"
            >
              <span class="h-1.5 w-1.5 rounded-full bg-current" />
              {{ statusBadgeMeta.label }}
            </span>

            <div v-if="showControls" class="screen-stage-actions flex items-center gap-1.5">
              <slot name="actions" />
              <el-button
                size="small"
                plain
                class="screen-stage-btn"
                title="立即刷新指标快照"
                aria-label="立即刷新指标快照"
                @click="emit('refresh')"
              >
                <el-icon><Refresh /></el-icon>
              </el-button>
              <el-button
                size="small"
                plain
                class="screen-stage-btn"
                title="切换浏览器全屏"
                aria-label="切换浏览器全屏"
                @click="toggleNativeFullscreen"
              >
                <el-icon><FullScreen /></el-icon>
              </el-button>
            </div>
          </div>
        </header>

        <div class="min-h-0 flex-1 overflow-auto">
          <AtengGridReadonlyRenderer
            :layout="layoutItems"
            :column="canvas.columns"
            :cell-height="canvas.rowHeight"
            :gap="canvas.gap"
            align-mode="gridstack"
          >
            <template #default="{ item }">
              <div
                :data-testid="`screen-runtime-widget-${item.id}`"
                class="h-full w-full"
              >
                <ScreenWidgetCard
                  :widget="item as ScreenWidgetConfig"
                  :result="metricsMap[String(item.id)]"
                  :theme="canvas.theme"
                  :realtime="true"
                  :loading="snapshotLoading"
                />
              </div>
            </template>

            <template #empty>
              <div class="flex h-full min-h-[360px] items-center justify-center">
                <el-empty description="当前大屏尚未编排任何指标卡片" />
              </div>
            </template>
          </AtengGridReadonlyRenderer>
        </div>
      </div>
    </AtengScaleBox>
  </section>
</template>

<style scoped>
.screen-runtime-stage--dark {
  color-scheme: dark;
  color: #f8fafc;
  background-color: #070b14;
}

.screen-runtime-stage--light {
  color-scheme: light;
  color: #0f172a;
  background-color: #f8fafc;
}

.screen-header--dark {
  background-color: rgba(15, 23, 42, 0.8);
  border-color: rgba(148, 163, 184, 0.18);
  color: #f8fafc;
}

.screen-header--light {
  background-color: rgba(255, 255, 255, 0.92);
  border-color: rgba(15, 23, 42, 0.1);
  color: #0f172a;
}

.screen-runtime-stage--dark .screen-header-subtext {
  color: #94a3b8;
}

.screen-runtime-stage--light .screen-header-subtext {
  color: #64748b;
}

.screen-mode-pill {
  background-color: rgba(56, 189, 248, 0.16);
  color: #38bdf8;
}

.screen-ws-badge--live {
  color: #10b981;
  border-color: rgba(16, 185, 129, 0.35);
  background-color: rgba(16, 185, 129, 0.12);
}

.screen-ws-badge--polling,
.screen-ws-badge--connecting {
  color: #38bdf8;
  border-color: rgba(56, 189, 248, 0.35);
  background-color: rgba(56, 189, 248, 0.12);
}

.screen-ws-badge--warn {
  color: #f59e0b;
  border-color: rgba(245, 158, 11, 0.35);
  background-color: rgba(245, 158, 11, 0.12);
}

.screen-ws-badge--stopped {
  color: #f87171;
  border-color: rgba(248, 113, 113, 0.35);
  background-color: rgba(248, 113, 113, 0.12);
}

.screen-runtime-stage--dark :deep(.screen-stage-actions .el-button) {
  --el-button-bg-color: rgba(30, 41, 59, 0.72);
  --el-button-border-color: rgba(148, 163, 184, 0.25);
  --el-button-text-color: #cbd5e1;
  --el-button-hover-bg-color: rgba(56, 189, 248, 0.14);
  --el-button-hover-border-color: rgba(56, 189, 248, 0.45);
  --el-button-hover-text-color: #38bdf8;
  --el-button-active-bg-color: rgba(56, 189, 248, 0.2);
  --el-button-active-border-color: rgba(56, 189, 248, 0.6);
  --el-button-active-text-color: #38bdf8;
}
</style>
