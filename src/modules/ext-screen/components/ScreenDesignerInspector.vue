<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElDivider,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs,
} from 'element-plus';
import { Delete, Refresh } from '@element-plus/icons-vue';
import type {
  MetricParamDefinition,
  ScreenCanvasConfig,
  ScreenCardType,
  ScreenMetricDefinition,
  ScreenThemeCode,
  ScreenWidgetConfig,
  ScreenWidgetVisualConfig,
} from '../api/types';
import {
  normalizeCardType,
  resolveSupportedCardTypes,
  SCREEN_CARD_TYPE_LABELS,
  SCREEN_SCALE_MODE_OPTIONS,
  SCREEN_THEME_OPTIONS,
} from '../screenHelper';

/**
 * 大屏全屏拖拽编排设计器右侧双 Tab 属性检查器：
 * 受控更新卡片标题、合法卡片形态、白名单指标参数、采样周期与视觉样式配置，以及画布全局参数。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ScreenDesignerInspector' });

const props = withDefaults(
  defineProps<{
    /** 当前选中的网格卡片节点。 */
    selectedWidget: ScreenWidgetConfig | null;
    /** 当前选中卡片关联的白名单指标定义。 */
    metricDefinition?: ScreenMetricDefinition | null;
    /** 画布全局配置。 */
    canvas: ScreenCanvasConfig;
    /** 当前卡片按需预览加载状态。 */
    previewLoading?: boolean;
  }>(),
  {
    metricDefinition: null,
    previewLoading: false,
  },
);

const emit = defineEmits<{
  (e: 'update-widget', widget: ScreenWidgetConfig, needsPreview: boolean): void;
  (e: 'update-canvas', canvas: ScreenCanvasConfig): void;
  (e: 'refresh-widget', widgetId: string): void;
  (e: 'remove-widget', widgetId: string): void;
}>();

const activeTab = ref<'widget' | 'canvas'>('widget');

const supportedCardTypes = computed<ScreenCardType[]>(() =>
  props.metricDefinition ? resolveSupportedCardTypes(props.metricDefinition) : ['kpi', 'line', 'bar', 'pie', 'gauge', 'rank'],
);

const minRefreshSeconds = computed<number>(() =>
  Math.max(1, props.metricDefinition?.minIntervalSeconds ?? 1),
);

const currentCardType = computed<ScreenCardType>(() =>
  normalizeCardType(props.selectedWidget?.data?.cardType),
);

const declaredParams = computed<MetricParamDefinition[]>(
  () => props.metricDefinition?.params ?? [],
);

function cloneWidget(): ScreenWidgetConfig | null {
  if (!props.selectedWidget) {
    return null;
  }
  return {
    ...props.selectedWidget,
    data: {
      ...props.selectedWidget.data,
      params: { ...(props.selectedWidget.data?.params ?? {}) },
      visualConfig: { ...(props.selectedWidget.data?.visualConfig ?? {}) },
    },
  };
}

function patchWidgetTop(patch: Partial<ScreenWidgetConfig>): void {
  const next = cloneWidget();
  if (!next) {
    return;
  }
  emit('update-widget', { ...next, ...patch }, false);
}

function patchWidgetData(
  patch: Partial<ScreenWidgetConfig['data']>,
  needsPreview = false,
): void {
  const next = cloneWidget();
  if (!next) {
    return;
  }
  next.data = { ...next.data, ...patch };
  emit('update-widget', next, needsPreview);
}

function patchWidgetParam(name: string, val: unknown): void {
  const next = cloneWidget();
  if (!next) {
    return;
  }
  const params = { ...next.data.params };
  if (val === undefined || val === null || val === '') {
    delete params[name];
  } else if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    params[name] = val;
  }
  next.data = { ...next.data, params };
  emit('update-widget', next, true);
}

function patchVisualConfig(patch: Partial<ScreenWidgetVisualConfig>): void {
  const next = cloneWidget();
  if (!next) {
    return;
  }
  next.data = {
    ...next.data,
    visualConfig: { ...next.data.visualConfig, ...patch },
  };
  emit('update-widget', next, false);
}

function patchCanvas(patch: Partial<ScreenCanvasConfig>): void {
  emit('update-canvas', { ...props.canvas, ...patch });
}

function handleThemeChange(nextTheme: ScreenThemeCode): void {
  const currentBg = props.canvas.backgroundColor?.trim().toLowerCase() ?? '';
  const patch: Partial<ScreenCanvasConfig> = { theme: nextTheme };
  if (nextTheme === 'ateng-light' && (!currentBg || currentBg === '#070b14')) {
    patch.backgroundColor = '#f8fafc';
  } else if (nextTheme !== 'ateng-light' && (!currentBg || currentBg === '#f8fafc')) {
    patch.backgroundColor = '#070b14';
  }
  patchCanvas(patch);
}
</script>

<template>
  <aside
    data-testid="screen-designer-inspector"
    class="box-border flex h-full w-72 shrink-0 flex-col border-l border-border bg-surface"
  >
    <el-tabs v-model="activeTab" stretch class="designer-inspector-tabs flex h-full flex-col">
      <el-tab-pane label="卡片属性" name="widget" class="box-border h-full overflow-y-auto px-3.5 pb-4">
        <div v-if="!selectedWidget" class="flex h-64 items-center justify-center">
          <el-empty description="请在画布中点击选中一张卡片" />
        </div>

        <el-form v-else label-position="top" size="small" class="flex flex-col gap-1">
          <div class="mb-2 flex items-center justify-between gap-2">
            <span class="font-mono-data text-[11px] text-ink-secondary">
              {{ selectedWidget.data.metricCode }}
            </span>
            <div class="flex items-center gap-1">
              <el-button
                data-testid="screen-designer-refresh-widget-btn"
                type="primary"
                plain
                size="small"
                :icon="Refresh"
                :loading="previewLoading"
                @click="emit('refresh-widget', selectedWidget.id)"
              >
                预览
              </el-button>
              <el-button
                data-testid="screen-designer-remove-widget-btn"
                type="danger"
                plain
                size="small"
                :icon="Delete"
                @click="emit('remove-widget', selectedWidget.id)"
              />
            </div>
          </div>

          <el-form-item label="卡片标题">
            <el-input
              :model-value="selectedWidget.data.title"
              data-testid="screen-inspector-title-input"
              maxlength="120"
              @update:model-value="val => patchWidgetData({ title: String(val) })"
            />
          </el-form-item>

          <div class="grid grid-cols-2 gap-2">
            <el-form-item label="卡片形态">
              <el-select
                :model-value="currentCardType"
                data-testid="screen-inspector-cardtype-select"
                class="w-full"
                @update:model-value="val => patchWidgetData({ cardType: val as ScreenCardType })"
              >
                <el-option
                  v-for="type in supportedCardTypes"
                  :key="type"
                  :label="SCREEN_CARD_TYPE_LABELS[type]"
                  :value="type"
                />
              </el-select>
            </el-form-item>

            <el-form-item :label="`采样周期(>=${minRefreshSeconds}s)`">
              <el-input-number
                :model-value="selectedWidget.data.refreshIntervalSec"
                :min="minRefreshSeconds"
                :max="3600"
                controls-position="right"
                class="w-full"
                @update:model-value="
                  val => patchWidgetData({ refreshIntervalSec: Math.max(minRefreshSeconds, Number(val) || minRefreshSeconds) })
                "
              />
            </el-form-item>
          </div>

          <template v-if="declaredParams.length > 0">
            <el-divider content-position="left">白名单指标参数</el-divider>
            <el-form-item
              v-for="param in declaredParams"
              :key="param.name"
              :label="param.label || param.name"
            >
              <el-select
                v-if="param.type === 'ENUM' && param.enumValues?.length"
                :model-value="selectedWidget.data.params[param.name]"
                :data-testid="`screen-inspector-param-${param.name}`"
                class="w-full"
                @update:model-value="val => patchWidgetParam(param.name, val)"
              >
                <el-option
                  v-for="opt in param.enumValues"
                  :key="opt"
                  :label="opt"
                  :value="opt"
                />
              </el-select>

              <el-switch
                v-else-if="param.type === 'BOOLEAN'"
                :model-value="Boolean(selectedWidget.data.params[param.name])"
                @update:model-value="val => patchWidgetParam(param.name, Boolean(val))"
              />

              <el-input-number
                v-else-if="param.type === 'INTEGER' || param.type === 'DECIMAL'"
                :model-value="
                  typeof selectedWidget.data.params[param.name] === 'number'
                    ? (selectedWidget.data.params[param.name] as number)
                    : undefined
                "
                :data-testid="`screen-inspector-param-${param.name}`"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchWidgetParam(param.name, val)"
              />

              <el-input
                v-else
                :model-value="String(selectedWidget.data.params[param.name] ?? '')"
                :data-testid="`screen-inspector-param-${param.name}`"
                clearable
                @update:model-value="val => patchWidgetParam(param.name, val)"
              />
            </el-form-item>
          </template>

          <el-divider content-position="left">视觉样式白名单</el-divider>

          <div class="grid grid-cols-2 gap-2">
            <el-form-item label="覆盖单位">
              <el-input
                :model-value="selectedWidget.data.visualConfig?.unit ?? ''"
                maxlength="32"
                clearable
                placeholder="默认跟随指标"
                @update:model-value="val => patchVisualConfig({ unit: String(val) || null })"
              />
            </el-form-item>

            <el-form-item label="小数位数">
              <el-input-number
                :model-value="selectedWidget.data.visualConfig?.decimals ?? undefined"
                :min="0"
                :max="6"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchVisualConfig({ decimals: val ?? null })"
              />
            </el-form-item>
          </div>

          <el-form-item label="主强调色 (Hex)">
            <el-input
              :model-value="selectedWidget.data.visualConfig?.accentColor ?? ''"
              clearable
              class="font-mono-data"
              placeholder="#38bdf8"
              @update:model-value="val => patchVisualConfig({ accentColor: String(val) || null })"
            />
          </el-form-item>

          <div
            v-if="currentCardType === 'line' || currentCardType === 'bar' || currentCardType === 'pie'"
            class="grid grid-cols-2 gap-2"
          >
            <el-form-item label="显示图例">
              <el-switch
                :model-value="selectedWidget.data.visualConfig?.showLegend !== false"
                @update:model-value="val => patchVisualConfig({ showLegend: Boolean(val) })"
              />
            </el-form-item>
            <el-form-item v-if="currentCardType === 'line'" label="平滑曲线">
              <el-switch
                :model-value="selectedWidget.data.visualConfig?.smooth !== false"
                @update:model-value="val => patchVisualConfig({ smooth: Boolean(val) })"
              />
            </el-form-item>
          </div>

          <div v-if="currentCardType === 'line'" class="grid grid-cols-2 gap-2">
            <el-form-item label="面积渐变">
              <el-switch
                :model-value="Boolean(selectedWidget.data.visualConfig?.areaStyle)"
                @update:model-value="val => patchVisualConfig({ areaStyle: Boolean(val) })"
              />
            </el-form-item>
            <el-form-item label="最大滑窗点数">
              <el-input-number
                :model-value="selectedWidget.data.visualConfig?.maxPoints ?? 12"
                :min="1"
                :max="500"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchVisualConfig({ maxPoints: val ?? 12 })"
              />
            </el-form-item>
          </div>

          <div v-if="currentCardType === 'kpi'" class="grid grid-cols-2 gap-2">
            <el-form-item label="展示趋势">
              <el-switch
                :model-value="selectedWidget.data.visualConfig?.showTrend !== false"
                @update:model-value="val => patchVisualConfig({ showTrend: Boolean(val) })"
              />
            </el-form-item>
            <el-form-item label="展示副标题">
              <el-switch
                :model-value="selectedWidget.data.visualConfig?.showSubtitle !== false"
                @update:model-value="val => patchVisualConfig({ showSubtitle: Boolean(val) })"
              />
            </el-form-item>
          </div>

          <div v-if="currentCardType === 'gauge'" class="grid grid-cols-2 gap-2">
            <el-form-item label="告警阈值">
              <el-input-number
                :model-value="selectedWidget.data.visualConfig?.thresholdWarn ?? 70"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchVisualConfig({ thresholdWarn: val ?? null })"
              />
            </el-form-item>
            <el-form-item label="严重阈值">
              <el-input-number
                :model-value="selectedWidget.data.visualConfig?.thresholdDanger ?? 90"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchVisualConfig({ thresholdDanger: val ?? null })"
              />
            </el-form-item>
          </div>

          <el-form-item v-if="currentCardType === 'rank'" label="榜单展示条数 (topN)">
            <el-input-number
              :model-value="selectedWidget.data.visualConfig?.topN ?? 5"
              :min="1"
              :max="50"
              controls-position="right"
              class="w-full"
              @update:model-value="val => patchVisualConfig({ topN: val ?? 5 })"
            />
          </el-form-item>

          <el-divider content-position="left">栅格坐标 (24 列)</el-divider>

          <div class="grid grid-cols-2 gap-2">
            <el-form-item label="列位置 (X)">
              <el-input-number
                :model-value="selectedWidget.x"
                :min="0"
                :max="23"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchWidgetTop({ x: Number(val) || 0 })"
              />
            </el-form-item>
            <el-form-item label="行位置 (Y)">
              <el-input-number
                :model-value="selectedWidget.y"
                :min="0"
                :max="200"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchWidgetTop({ y: Number(val) || 0 })"
              />
            </el-form-item>
            <el-form-item label="列宽 (W)">
              <el-input-number
                :model-value="selectedWidget.w"
                :min="1"
                :max="24"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchWidgetTop({ w: Math.max(1, Number(val) || 1) })"
              />
            </el-form-item>
            <el-form-item label="行高 (H)">
              <el-input-number
                :model-value="selectedWidget.h"
                :min="1"
                :max="60"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchWidgetTop({ h: Math.max(1, Number(val) || 1) })"
              />
            </el-form-item>
          </div>
        </el-form>
      </el-tab-pane>

      <el-tab-pane label="画布配置" name="canvas" class="box-border h-full overflow-y-auto px-3.5 pb-4">
        <el-form label-position="top" size="small" class="flex flex-col gap-1">
          <div class="grid grid-cols-2 gap-2">
            <el-form-item label="基准宽度 (px)">
              <el-input-number
                :model-value="canvas.width"
                :min="640"
                :max="7680"
                :step="80"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchCanvas({ width: Number(val) || 1920 })"
              />
            </el-form-item>
            <el-form-item label="基准高度 (px)">
              <el-input-number
                :model-value="canvas.height"
                :min="480"
                :max="4320"
                :step="60"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchCanvas({ height: Number(val) || 1080 })"
              />
            </el-form-item>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <el-form-item label="栅格行高 (px)">
              <el-input-number
                :model-value="canvas.rowHeight"
                :min="20"
                :max="200"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchCanvas({ rowHeight: Number(val) || 40 })"
              />
            </el-form-item>
            <el-form-item label="卡片间距 (px)">
              <el-input-number
                :model-value="canvas.gap"
                :min="0"
                :max="48"
                controls-position="right"
                class="w-full"
                @update:model-value="val => patchCanvas({ gap: Number(val) || 0 })"
              />
            </el-form-item>
          </div>

          <el-form-item label="缩放适应模式">
            <el-select
              :model-value="canvas.scaleMode"
              class="w-full"
              @update:model-value="val => patchCanvas({ scaleMode: val })"
            >
              <el-option
                v-for="item in SCREEN_SCALE_MODE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="画布视觉主题">
            <el-select
              :model-value="canvas.theme"
              class="w-full"
              @update:model-value="val => handleThemeChange(val)"
            >
              <el-option
                v-for="item in SCREEN_THEME_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="背景颜色">
            <el-input
              :model-value="canvas.backgroundColor"
              class="font-mono-data"
              @update:model-value="val => patchCanvas({ backgroundColor: String(val) || '#070b14' })"
            />
          </el-form-item>

          <el-form-item label="顶部大屏标题栏">
            <el-switch
              :model-value="canvas.showHeader"
              @update:model-value="val => patchCanvas({ showHeader: Boolean(val) })"
            />
          </el-form-item>

          <el-form-item label="画布副标题">
            <el-input
              :model-value="canvas.subtitle ?? ''"
              maxlength="200"
              clearable
              @update:model-value="val => patchCanvas({ subtitle: String(val) || null })"
            />
          </el-form-item>
        </el-form>
      </el-tab-pane>
    </el-tabs>
  </aside>
</template>

<style scoped>
.designer-inspector-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  padding: 0 12px;
  flex-shrink: 0;
}

.designer-inspector-tabs :deep(.el-tabs__content) {
  flex: 1 1 0%;
  min-height: 0;
}
</style>
