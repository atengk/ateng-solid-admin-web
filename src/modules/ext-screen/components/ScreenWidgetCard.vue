<script setup lang="ts">
import { computed, watch } from 'vue';
import '@atengk/echarts-vue/style.css';
import {
  AtengECharts,
  ensureBuiltinThemes,
  useStreamingWindow,
  type EChartsOption,
} from '@atengk/echarts-vue';
import { ElIcon, ElTag } from 'element-plus';
import { Bottom, Top, WarningFilled } from '@element-plus/icons-vue';
import type {
  ScreenThemeCode,
  ScreenWidgetConfig,
  ScreenWidgetMetricResultVO,
  TimeSeriesMetricData,
} from '../api/types';
import {
  buildWidgetChartOption,
  extractKpiData,
  extractRankRows,
  formatMetricNumber,
  formatScreenTimestamp,
  normalizeCardType,
} from '../screenHelper';

/**
 * 实时数据大屏标准 6 类可视化卡片渲染器（零 gridstack 依赖）：
 * 支持 KPI 数字指标卡、折线图、柱状图、环形饼图、仪表盘与排行榜，
 * 针对时序高频推流内置 useStreamingWindow 滑窗缓冲，并启用 CSS Containment 隔离重绘边界。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenWidgetCard' });

ensureBuiltinThemes();

const props = withDefaults(
  defineProps<{
    /** 卡片画布配置节点。 */
    widget: ScreenWidgetConfig;
    /** 卡片当前指标采样或实时推流结果。 */
    result?: ScreenWidgetMetricResultVO | null;
    /** 画布当前主题编码。 */
    theme?: ScreenThemeCode;
    /** 是否处于实时运行/投屏态（启用滑窗与帧合并增量刷新）。 */
    realtime?: boolean;
    /** 是否处于首帧加载态。 */
    loading?: boolean;
    /** 设计态选中高亮。 */
    selected?: boolean;
    /** 是否允许显示拖拽手柄样式。 */
    editable?: boolean;
  }>(),
  {
    result: null,
    theme: 'ateng-screen-dark',
    realtime: false,
    loading: false,
    selected: false,
    editable: false,
  },
);

const cardType = computed(() => normalizeCardType(props.widget.data?.cardType));
const visual = computed(() => props.widget.data?.visualConfig ?? {});
const isLight = computed(() => props.theme === 'ateng-light');

interface StreamingTick {
  category: string;
  seriesValues: Array<{ name: string; value: number }>;
  unit?: string | null;
}

const streamingWindow = useStreamingWindow<StreamingTick>({
  maxPoints: Math.max(1, props.widget.data?.visualConfig?.maxPoints ?? 24),
  batchWithRaf: true,
});

watch(
  () => [props.result?.sampledAt, props.result?.data, props.realtime] as const,
  ([, rawData, isRealtime]) => {
    if (!isRealtime || (cardType.value !== 'line' && cardType.value !== 'bar')) {
      return;
    }
    if (props.result?.dataShape !== 'TIME_SERIES' || !rawData || typeof rawData !== 'object') {
      return;
    }
    const ts = rawData as Partial<TimeSeriesMetricData>;
    const categories = Array.isArray(ts.categories) ? ts.categories : [];
    const seriesList = Array.isArray(ts.series) ? ts.series : [];
    if (categories.length === 0 || seriesList.length === 0) {
      return;
    }
    const ticks: StreamingTick[] = categories.map((category, idx) => ({
      category,
      unit: ts.unit,
      seriesValues: seriesList.map(series => ({
        name: series.name,
        value: Number(series.values?.[idx] ?? 0) || 0,
      })),
    }));
    if (ticks.length > 1) {
      streamingWindow.clear(false);
      streamingWindow.pushBatch(ticks);
    } else if (ticks[0]) {
      streamingWindow.push(ticks[0]);
    }
  },
  { immediate: true },
);

const streamingSeriesData = computed<TimeSeriesMetricData | null>(() => {
  if (!props.realtime || streamingWindow.data.value.length === 0) {
    return null;
  }
  const ticks = streamingWindow.data.value;
  const seriesNames = ticks[0]?.seriesValues.map(s => s.name) ?? [];
  return {
    categories: ticks.map(t => t.category),
    unit: ticks[ticks.length - 1]?.unit ?? null,
    series: seriesNames.map((name, sIdx) => ({
      name,
      values: ticks.map(tick => tick.seriesValues[sIdx]?.value ?? 0),
    })),
  };
});

const kpiData = computed(() => (cardType.value === 'kpi' ? extractKpiData(props.result) : null));
const kpiDisplayUnit = computed(
  () => visual.value.unit?.trim() || kpiData.value?.unit?.trim() || '',
);
const kpiTargetRatio = computed<number | null>(() => {
  if (!kpiData.value?.target) {
    return null;
  }
  const currentVal = Number(kpiData.value.value);
  const targetVal = Number(kpiData.value.target);
  if (!Number.isFinite(currentVal) || !Number.isFinite(targetVal) || targetVal <= 0) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round((currentVal / targetVal) * 100)));
});

const rankRows = computed(() =>
  cardType.value === 'rank' ? extractRankRows(props.result, visual.value) : [],
);

const isChartCard = computed(
  () =>
    cardType.value === 'line' ||
    cardType.value === 'bar' ||
    cardType.value === 'pie' ||
    cardType.value === 'gauge',
);

const hasError = computed(() => Boolean(props.result?.errorMsg));

const chartOption = computed<EChartsOption>(() =>
  buildWidgetChartOption(
    cardType.value,
    visual.value,
    props.result,
    props.theme,
    streamingSeriesData.value,
  ),
);

const kpiAccentStyle = computed(() => ({
  color: visual.value.accentColor || 'var(--screen-accent)',
}));

const rankFillStyle = computed(() => ({
  backgroundColor: visual.value.accentColor || 'var(--screen-accent)',
}));
</script>

<template>
  <article
    class="screen-widget-card box-border flex h-full w-full flex-col overflow-hidden rounded-[var(--solid-radius-lg)] border p-3 transition-colors"
    :class="[
      isLight ? 'screen-widget-card--light' : 'screen-widget-card--dark',
      selected ? 'screen-widget-card--selected' : '',
    ]"
  >
    <header
      class="mb-2 flex shrink-0 items-center justify-between gap-2"
      :class="{ 'screen-widget-drag-handle cursor-grab': editable }"
    >
      <div class="flex min-w-0 items-center gap-2">
        <span
          class="inline-block h-3 w-1 shrink-0 rounded-full"
          :style="{ backgroundColor: visual.accentColor || 'var(--screen-accent)' }"
        />
        <h3 class="m-0 truncate text-[13px] font-semibold leading-tight screen-card-title">
          {{ widget.data?.title || '未命名卡片' }}
        </h3>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <span
          v-if="result?.sampledAt"
          class="font-mono-data text-[11px] screen-card-muted"
          :title="result.sampledAt"
        >
          {{ formatScreenTimestamp(result.sampledAt) }}
        </span>
      </div>
    </header>

    <div class="relative flex min-h-0 min-w-0 flex-1 flex-col justify-center overflow-hidden">
      <div
        v-if="loading && !result"
        class="box-border flex h-full flex-col justify-between gap-2.5 py-2"
      >
        <div
          class="h-4 w-28 animate-pulse rounded"
          :class="isLight ? 'bg-slate-200/80' : 'bg-slate-700/35'"
        />
        <div
          class="flex-1 animate-pulse rounded-lg"
          :class="isLight ? 'bg-slate-100/90' : 'bg-slate-800/45'"
        />
        <div
          class="h-3 w-20 animate-pulse rounded"
          :class="isLight ? 'bg-slate-200/70' : 'bg-slate-700/30'"
        />
      </div>

      <div
        v-else-if="hasError"
        class="box-border flex h-full flex-col items-center justify-center gap-1.5 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-center"
      >
        <el-icon :size="18" class="text-[var(--solid-danger)]"><WarningFilled /></el-icon>
        <span class="text-xs font-medium text-[var(--solid-danger)]">指标采集异常</span>
        <span class="line-clamp-2 text-[11px] screen-card-muted">{{ result?.errorMsg }}</span>
      </div>

      <template v-else-if="cardType === 'kpi'">
        <div v-if="kpiData" class="box-border flex h-full flex-col justify-between py-1">
          <div class="flex items-baseline gap-2">
            <span
              class="tabular-nums text-[32px] font-bold leading-none tracking-tight"
              :style="kpiAccentStyle"
            >
              {{ formatMetricNumber(kpiData.value, visual.decimals) }}
            </span>
            <span v-if="kpiDisplayUnit" class="text-xs font-medium screen-card-muted">
              {{ kpiDisplayUnit }}
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <el-tag
              v-if="visual.showTrend !== false && kpiData.delta !== undefined && kpiData.delta !== null"
              size="small"
              :type="kpiData.trend === 'down' ? 'danger' : 'success'"
              effect="light"
              class="tabular-nums"
            >
              <span class="inline-flex items-center gap-0.5">
                <el-icon :size="12">
                  <Bottom v-if="kpiData.trend === 'down'" />
                  <Top v-else />
                </el-icon>
                {{ kpiData.delta }}%
              </span>
            </el-tag>
            <span
              v-if="visual.showSubtitle !== false && kpiData.subtitle"
              class="truncate text-xs screen-card-muted"
            >
              {{ kpiData.subtitle }}
            </span>
          </div>

          <div v-if="kpiTargetRatio !== null" class="flex flex-col gap-1 pt-1">
            <div class="flex items-center justify-between text-[11px] screen-card-muted tabular-nums">
              <span>目标达成</span>
              <span>{{ kpiTargetRatio }}%</span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full screen-progress-track">
              <div
                class="h-full rounded-full transition-all duration-300"
                :style="{ width: `${kpiTargetRatio}%`, ...rankFillStyle }"
              />
            </div>
          </div>
        </div>
        <div v-else class="flex h-full items-center justify-center text-xs screen-card-muted">
          暂无指标数据
        </div>
      </template>

      <template v-else-if="cardType === 'rank'">
        <div v-if="rankRows.length > 0" class="box-border flex h-full flex-col justify-center gap-2 overflow-y-auto pr-1">
          <div v-for="(row, idx) in rankRows" :key="row.label" class="flex flex-col gap-1">
            <div class="flex items-center justify-between gap-2 text-xs">
              <div class="flex min-w-0 items-center gap-1.5">
                <span
                  class="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-semibold tabular-nums"
                  :class="idx < 3 ? 'screen-rank-badge--top' : 'screen-rank-badge'"
                >
                  {{ idx + 1 }}
                </span>
                <span class="truncate screen-card-title">{{ row.label }}</span>
              </div>
              <span class="shrink-0 font-mono-data text-xs font-medium screen-card-title">
                {{ formatMetricNumber(row.value, visual.decimals) }}{{ row.unit }}
              </span>
            </div>
            <div class="h-1.5 w-full overflow-hidden rounded-full screen-progress-track">
              <div
                class="h-full rounded-full transition-all duration-300"
                :style="{ width: `${row.ratio}%`, ...rankFillStyle }"
              />
            </div>
          </div>
        </div>
        <div v-else class="flex h-full items-center justify-center text-xs screen-card-muted">
          暂无排行数据
        </div>
      </template>

      <AtengECharts
        v-else-if="isChartCard"
        :option="chartOption"
        :theme="theme"
        :realtime="realtime"
        :not-merge="!realtime"
        :empty="!result"
        height="100%"
      />
    </div>
  </article>
</template>

<style scoped>
.screen-widget-card {
  box-sizing: border-box;
  --screen-accent: #38bdf8;
  content-visibility: auto;
  contain-intrinsic-size: auto 240px;
}

@supports not (content-visibility: auto) {
  .screen-widget-card {
    contain: layout style paint;
  }
}

.screen-widget-card--dark {
  background-color: rgba(15, 23, 42, 0.84);
  border-color: rgba(148, 163, 184, 0.18);
  color: #f8fafc;
}

.screen-widget-card--light {
  background-color: rgba(255, 255, 255, 0.96);
  border-color: rgba(15, 23, 42, 0.12);
  color: #0f172a;
}

.screen-widget-card--selected {
  border-color: var(--solid-primary);
  box-shadow: 0 0 0 1px var(--solid-primary);
}

.screen-card-title {
  color: inherit;
}

.screen-widget-card--dark .screen-card-muted {
  color: #94a3b8;
}

.screen-widget-card--light .screen-card-muted {
  color: #64748b;
}

.screen-widget-card--dark .screen-progress-track {
  background-color: rgba(148, 163, 184, 0.16);
}

.screen-widget-card--light .screen-progress-track {
  background-color: rgba(15, 23, 42, 0.08);
}

.screen-rank-badge--top {
  background-color: rgba(56, 189, 248, 0.22);
  color: #38bdf8;
}

.screen-rank-badge {
  background-color: rgba(148, 163, 184, 0.18);
  color: #94a3b8;
}
</style>
