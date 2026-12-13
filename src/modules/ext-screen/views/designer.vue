<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import '@atengk/grid-layout-vue/style.css';
import {
  AtengGridItem,
  AtengGridLayout,
  AtengGridPaletteItem,
  AtengScaleBox,
  type GridLayoutItem,
} from '@atengk/grid-layout-vue';
import { useEventListener } from '@atengk/vue';
import { ElButton, ElEmpty, ElInput, ElMessage, ElSkeleton, ElTag } from 'element-plus';
import { ArrowLeft, Check, Plus, Refresh, Upload, View } from '@element-plus/icons-vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { TENANT_ID_STORAGE_KEY } from '@/config/brand';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { DEFAULT_TENANT_ID, resolveContextualErrorMessage } from '@/utils/http';
import {
  discardScreenDraft,
  getScreenDetail,
  getScreenMetricCatalog,
  previewScreenMetrics,
  publishScreen,
  saveScreenDraft,
} from '../api/screenAdmin';
import type {
  ScreenCanvasConfig,
  ScreenDetailVO,
  ScreenMetricDefinition,
  ScreenMetricGroupVO,
  ScreenMetricPreviewItem,
  ScreenSchema,
  ScreenWidgetConfig,
  ScreenWidgetData,
  ScreenWidgetMetricResultVO,
} from '../api/types';
import ScreenDesignerInspector from '../components/ScreenDesignerInspector.vue';
import ScreenWidgetCard from '../components/ScreenWidgetCard.vue';
import {
  buildDefaultWidgetFromMetric,
  createEmptyScreenSchema,
  normalizeScreenSchema,
  resolveScreenStatusMeta,
  sanitizeSchemaForSubmit,
  SCREEN_CARD_TYPE_LABELS,
  SCREEN_PERMS,
} from '../screenHelper';

/**
 * 全屏 24 列大屏拖拽编排设计器（脱壳无布局路由 /ext/screen/designer/:id）：
 * 消费 AtengScaleBox + AtengGridLayout + AtengGridPaletteItem 实现所见即所得编排；
 * 仅在首屏、新增卡片、改参或手动刷新时按需调用 POST /metrics/preview，杜绝拖拽期 WS 抖动；
 * 超管切换工作租户时自动回跳管理列表。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ExtScreenDesigner' });

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const tenantStore = useTenantStore();

const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const publishing = ref<boolean>(false);
const previewing = ref<boolean>(false);
const dirty = ref<boolean>(false);
const metricKeyword = ref<string>('');

const detail = ref<ScreenDetailVO | null>(null);
const schema = ref<ScreenSchema>(createEmptyScreenSchema());
const metricGroups = ref<ScreenMetricGroupVO[]>([]);
const previewMap = ref<Record<string, ScreenWidgetMetricResultVO>>({});
const selectedWidgetId = ref<string>('');

let previewDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const screenId = computed<string>(() => String(route.params.id ?? '').trim());
const canPublish = computed(() => authStore.hasPermission(SCREEN_PERMS.PUBLISH));

const metricLookup = computed<Map<string, ScreenMetricDefinition>>(() => {
  const map = new Map<string, ScreenMetricDefinition>();
  for (const group of metricGroups.value) {
    for (const metric of group.metrics) {
      map.set(metric.metricCode, metric);
    }
  }
  return map;
});

const filteredGroups = computed<ScreenMetricGroupVO[]>(() => {
  const kw = metricKeyword.value.trim().toLowerCase();
  if (!kw) {
    return metricGroups.value;
  }
  return metricGroups.value
    .map(group => ({
      group: group.group,
      metrics: group.metrics.filter(
        m =>
          m.name.toLowerCase().includes(kw) ||
          m.metricCode.toLowerCase().includes(kw) ||
          (m.description ?? '').toLowerCase().includes(kw),
      ),
    }))
    .filter(group => group.metrics.length > 0);
});

const layoutItems = computed<GridLayoutItem<ScreenWidgetData>[]>({
  get: () => schema.value.widgets,
  set: next => {
    syncLayoutFromGrid(next);
  },
});

const selectedWidget = computed<ScreenWidgetConfig | null>(
  () => schema.value.widgets.find(w => w.id === selectedWidgetId.value) ?? null,
);

const selectedMetricDefinition = computed<ScreenMetricDefinition | null>(() => {
  const code = selectedWidget.value?.data?.metricCode;
  return code ? metricLookup.value.get(code) ?? null : null;
});

function clearPreviewTimer(): void {
  if (previewDebounceTimer !== null) {
    clearTimeout(previewDebounceTimer);
    previewDebounceTimer = null;
  }
}

function buildPaletteItem(def: ScreenMetricDefinition): Partial<GridLayoutItem<ScreenWidgetData>> {
  const sample = buildDefaultWidgetFromMetric(def, schema.value.widgets);
  return {
    w: sample.w,
    h: sample.h,
    minW: sample.minW,
    minH: sample.minH,
    data: sample.data,
  };
}

function applyPreviewResults(items: readonly ScreenWidgetMetricResultVO[]): void {
  const next = { ...previewMap.value };
  for (const item of items) {
    if (item.widgetKey) {
      next[item.widgetKey] = item;
    }
  }
  previewMap.value = next;
}

async function runPreviewForWidgets(widgets: readonly ScreenWidgetConfig[]): Promise<void> {
  const items: ScreenMetricPreviewItem[] = widgets
    .filter(w => Boolean(w.data?.metricCode))
    .map(w => ({
      widgetKey: w.id,
      metricCode: w.data.metricCode,
      params: w.data.params,
    }));
  if (items.length === 0) {
    return;
  }
  previewing.value = true;
  try {
    const results = await previewScreenMetrics({ items });
    applyPreviewResults(results);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '指标预览加载失败'));
  } finally {
    previewing.value = false;
  }
}

async function loadDesigner(): Promise<void> {
  if (!screenId.value) {
    return;
  }
  loading.value = true;
  try {
    const [loadedDetail, catalog] = await Promise.all([
      getScreenDetail(screenId.value),
      getScreenMetricCatalog(),
    ]);
    detail.value = loadedDetail;
    metricGroups.value = catalog;
    schema.value = normalizeScreenSchema(
      loadedDetail.draftSchema ??
        createEmptyScreenSchema(
          loadedDetail.canvasWidth,
          loadedDetail.canvasHeight,
          loadedDetail.themeCode,
        ),
    );
    selectedWidgetId.value = schema.value.widgets[0]?.id ?? '';
    dirty.value = false;
    await runPreviewForWidgets(schema.value.widgets);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '加载大屏设计器数据失败'));
  } finally {
    loading.value = false;
  }
}

function syncLayoutFromGrid(nextItems: GridLayoutItem<ScreenWidgetData>[]): void {
  const normalizedWidgets: ScreenWidgetConfig[] = nextItems.map(item => {
    const existing = schema.value.widgets.find(w => w.id === String(item.id));
    const safeId =
      existing?.id ||
      (item.id ? String(item.id) : `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`);
    const data = item.data ?? existing?.data;
    return {
      id: safeId,
      x: Number(item.x) || 0,
      y: Number(item.y) || 0,
      w: Math.max(1, Number(item.w) || 6),
      h: Math.max(1, Number(item.h) || 4),
      minW: item.minW ?? existing?.minW ?? 4,
      minH: item.minH ?? existing?.minH ?? 4,
      locked: Boolean(item.locked ?? existing?.locked),
      data: data as ScreenWidgetData,
    };
  });
  schema.value = {
    ...schema.value,
    widgets: normalizedWidgets,
  };
  dirty.value = true;
}

function handleDropItem(dropped: GridLayoutItem<ScreenWidgetData>): void {
  if (!dropped.data?.metricCode) {
    return;
  }
  const targetId = String(dropped.id || '');
  const matched = schema.value.widgets.find(w => w.id === targetId);
  if (matched) {
    selectedWidgetId.value = matched.id;
    void runPreviewForWidgets([matched]);
  }
}

function handleAddMetricWidget(def: ScreenMetricDefinition): void {
  const newWidget = buildDefaultWidgetFromMetric(def, schema.value.widgets);
  schema.value = {
    ...schema.value,
    widgets: [...schema.value.widgets, newWidget],
  };
  selectedWidgetId.value = newWidget.id;
  dirty.value = true;
  void runPreviewForWidgets([newWidget]);
}

function handleUpdateWidget(updated: ScreenWidgetConfig, needsPreview: boolean): void {
  schema.value = {
    ...schema.value,
    widgets: schema.value.widgets.map(item => (item.id === updated.id ? updated : item)),
  };
  dirty.value = true;
  if (needsPreview) {
    clearPreviewTimer();
    previewDebounceTimer = setTimeout(() => {
      void runPreviewForWidgets([updated]);
    }, 300);
  }
}

function handleUpdateCanvas(nextCanvas: ScreenCanvasConfig): void {
  schema.value = {
    ...schema.value,
    canvas: nextCanvas,
  };
  dirty.value = true;
}

function handleRefreshWidget(widgetId: string): void {
  const widget = schema.value.widgets.find(item => item.id === widgetId);
  if (widget) {
    void runPreviewForWidgets([widget]);
  }
}

function handleRemoveWidget(widgetId: string): void {
  const nextWidgets = schema.value.widgets.filter(item => item.id !== widgetId);
  schema.value = {
    ...schema.value,
    widgets: nextWidgets,
  };
  if (selectedWidgetId.value === widgetId) {
    selectedWidgetId.value = nextWidgets[0]?.id ?? '';
  }
  dirty.value = true;
}

async function handleSaveDraft(): Promise<boolean> {
  if (!detail.value || saving.value) {
    return false;
  }
  saving.value = true;
  try {
    const cleanSchema = sanitizeSchemaForSubmit(schema.value);
    const updated = await saveScreenDraft(detail.value.id, {
      draftSchema: cleanSchema,
      version: detail.value.version,
    });
    detail.value = updated;
    schema.value = normalizeScreenSchema(updated.draftSchema ?? cleanSchema);
    dirty.value = false;
    ElMessage.success(`已保存草稿 (v${updated.draftVersion})`);
    return true;
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '保存大屏草稿失败'));
    return false;
  } finally {
    saving.value = false;
  }
}

async function handleSaveAndPublish(): Promise<void> {
  if (!detail.value || publishing.value) {
    return;
  }
  publishing.value = true;
  try {
    if (dirty.value) {
      const saved = await handleSaveDraft();
      if (!saved) {
        return;
      }
    }
    const published = await publishScreen(detail.value.id, {
      version: detail.value.version,
    });
    detail.value = published;
    ElMessage.success(`已发布大屏【${published.screenName}】(v${published.publishedVersion})`);
  } catch (error) {
    ElMessage.error(resolveContextualErrorMessage(error, '发布大屏失败'));
  } finally {
    publishing.value = false;
  }
}

async function handleDiscardDraft(): Promise<void> {
  if (!detail.value || detail.value.publishedVersion <= 0) {
    return;
  }
  await runConfirmedAction({
    title: '放弃草稿还原确认',
    message: `确认放弃未发布草稿并还原为已发布快照（v${detail.value.publishedVersion}）吗？`,
    confirmButtonText: '确认还原',
    successMessage: '已还原草稿画布至已发布快照',
    errorFallback: '放弃草稿失败',
    execute: async () => {
      if (!detail.value) {
        return;
      }
      const reverted = await discardScreenDraft(detail.value.id, {
        version: detail.value.version,
      });
      detail.value = reverted;
      schema.value = normalizeScreenSchema(reverted.draftSchema);
      dirty.value = false;
      await runPreviewForWidgets(schema.value.widgets);
    },
  });
}

function handleOpenDraftPreview(): void {
  if (!screenId.value) {
    return;
  }
  const target = router.resolve({
    path: `/ext/screen/view/${screenId.value}`,
    query: { mode: 'draft' },
  });
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(target.href, '_blank', 'noopener,noreferrer');
    return;
  }
  void router.push(target.fullPath);
}

watch(
  () => tenantStore.activeTenantId,
  (nextTenant, prevTenant) => {
    if (prevTenant && nextTenant !== prevTenant) {
      clearPreviewTimer();
      void router.replace('/ext/screen');
    }
  },
);

if (typeof window !== 'undefined') {
  useEventListener(window, 'storage', (event: Event) => {
    const storageEvent = event as StorageEvent;
    if (storageEvent.key !== TENANT_ID_STORAGE_KEY) {
      return;
    }
    const nextTenant = storageEvent.newValue?.trim() || DEFAULT_TENANT_ID;
    if (nextTenant !== tenantStore.activeTenantId) {
      tenantStore.syncExternalTenantId(nextTenant);
    }
  });
}

onMounted(() => {
  void loadDesigner();
});

onBeforeUnmount(() => {
  clearPreviewTimer();
});
</script>

<template>
  <section
    data-testid="ext-screen-designer-page"
    class="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-ink"
  >
    <header class="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
      <div class="flex min-w-0 items-center gap-3">
        <el-button :icon="ArrowLeft" size="small" @click="router.push('/ext/screen')">
          返回列表
        </el-button>
        <div class="flex min-w-0 items-center gap-2">
          <h1 class="m-0 truncate text-sm font-semibold text-ink">
            {{ detail?.screenName || '实时大屏设计器' }}
          </h1>
          <el-tag
            v-if="detail"
            size="small"
            :type="resolveScreenStatusMeta(detail.status).tagType"
            :effect="resolveScreenStatusMeta(detail.status).effect"
          >
            {{ resolveScreenStatusMeta(detail.status).label }}
          </el-tag>
          <span v-if="detail" class="font-mono-data text-xs text-ink-secondary">
            草稿 v{{ detail.draftVersion }} / 已发布 v{{ detail.publishedVersion }}
          </span>
          <el-tag v-if="dirty" size="small" type="warning" effect="plain">未保存修改</el-tag>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <el-button
          size="small"
          :icon="Refresh"
          :loading="previewing"
          @click="runPreviewForWidgets(schema.widgets)"
        >
          刷新预览
        </el-button>
        <el-button
          v-if="detail && detail.publishedVersion > 0"
          size="small"
          @click="handleDiscardDraft"
        >
          放弃草稿
        </el-button>
        <el-button
          data-testid="screen-designer-preview-btn"
          size="small"
          :icon="View"
          @click="handleOpenDraftPreview"
        >
          草稿预览
        </el-button>
        <el-button
          data-testid="screen-designer-save-btn"
          size="small"
          type="primary"
          plain
          :icon="Check"
          :loading="saving"
          @click="handleSaveDraft"
        >
          保存草稿
        </el-button>
        <el-button
          v-if="canPublish"
          data-testid="screen-designer-publish-btn"
          size="small"
          type="primary"
          :icon="Upload"
          :loading="publishing"
          @click="handleSaveAndPublish"
        >
          保存并发布
        </el-button>
      </div>
    </header>

    <div v-if="loading" class="flex flex-1 items-center justify-center p-8">
      <el-skeleton :rows="8" animated class="max-w-2xl" />
    </div>

    <div v-else class="flex min-h-0 flex-1 overflow-hidden">
      <aside class="box-border flex h-full w-60 shrink-0 flex-col border-r border-border bg-surface">
        <div class="border-b border-border p-3">
          <div class="mb-2 text-xs font-semibold text-ink-secondary">白名单指标物料</div>
          <el-input
            v-model="metricKeyword"
            size="small"
            clearable
            placeholder="检索指标名称或编码"
          />
        </div>

        <div class="flex-1 overflow-y-auto p-3">
          <el-empty v-if="filteredGroups.length === 0" description="暂无可用白名单指标" />

          <div v-for="group in filteredGroups" :key="group.group" class="mb-4 last:mb-0">
            <div class="mb-2 text-xs font-medium text-ink-secondary">{{ group.group }}</div>
            <div class="flex flex-col gap-2">
              <AtengGridPaletteItem
                v-for="metric in group.metrics"
                :key="metric.metricCode"
                :item="buildPaletteItem(metric)"
              >
                <div
                  :data-testid="`screen-designer-metric-item-${metric.metricCode}`"
                  class="rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle p-2.5 transition-colors hover:border-[var(--solid-primary)]"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="truncate text-xs font-semibold text-ink">{{ metric.name }}</div>
                      <div class="truncate font-mono-data text-[11px] text-ink-secondary">
                        {{ metric.metricCode }}
                      </div>
                    </div>
                    <el-button
                      size="small"
                      type="primary"
                      link
                      :icon="Plus"
                      @click.stop="handleAddMetricWidget(metric)"
                    >
                      添加
                    </el-button>
                  </div>
                  <div class="mt-1.5 flex flex-wrap gap-1">
                    <el-tag
                      v-for="cardType in metric.supportedCardTypes"
                      :key="cardType"
                      size="small"
                      effect="plain"
                    >
                      {{
                        SCREEN_CARD_TYPE_LABELS[
                          cardType.toLowerCase() as keyof typeof SCREEN_CARD_TYPE_LABELS
                        ] || cardType
                      }}
                    </el-tag>
                  </div>
                </div>
              </AtengGridPaletteItem>
            </div>
          </div>
        </div>
      </aside>

      <main
        data-testid="screen-designer-canvas"
        class="designer-workbench box-border relative min-w-0 flex-1 overflow-hidden p-4"
      >
        <AtengScaleBox
          :width="schema.canvas.width"
          :height="schema.canvas.height"
          mode="fit"
          background="transparent"
        >
          <template #default="{ scale }">
            <div
              class="box-border flex h-full w-full flex-col rounded-xl border px-5 py-4 shadow-2xl"
              :class="
                schema.canvas.theme === 'ateng-light'
                  ? 'border-slate-300/90 text-slate-900'
                  : 'border-slate-700/60 text-slate-100'
              "
              :style="{
                backgroundColor: schema.canvas.backgroundColor,
                '--at-grid-line-color':
                  schema.canvas.theme === 'ateng-light'
                    ? 'rgba(15, 23, 42, 0.08)'
                    : 'rgba(148, 163, 184, 0.14)',
              }"
            >
              <div
                v-if="schema.canvas.showHeader !== false"
                class="box-border mb-3 flex shrink-0 items-center justify-between gap-4 rounded-xl border px-5 py-3"
                :class="
                  schema.canvas.theme === 'ateng-light'
                    ? 'border-slate-900/10 bg-white/90 text-slate-900'
                    : 'border-slate-400/20 bg-slate-900/80 text-slate-100'
                "
              >
                <div class="flex min-w-0 flex-col gap-0.5">
                  <div class="flex items-center gap-2.5">
                    <span class="truncate text-xl font-bold tracking-tight">
                      {{ detail?.screenName || '未命名大屏' }}
                    </span>
                    <span class="shrink-0 rounded bg-sky-500/15 px-2 py-0.5 text-xs font-medium text-sky-400">
                      编排设计态
                    </span>
                  </div>
                  <span
                    class="truncate text-xs"
                    :class="schema.canvas.theme === 'ateng-light' ? 'text-slate-500' : 'text-slate-400'"
                  >
                    {{ schema.canvas.subtitle || '点击左侧指标「添加」或拖拽物料到画布中自由编排' }}
                  </span>
                </div>
                <span
                  class="shrink-0 font-mono-data text-xs"
                  :class="schema.canvas.theme === 'ateng-light' ? 'text-slate-500' : 'text-slate-400'"
                >
                  {{ schema.canvas.columns }} 列 · {{ schema.canvas.width }}×{{ schema.canvas.height }}
                </span>
              </div>

              <div class="relative min-h-0 flex-1 overflow-y-auto">
                <div
                  v-if="layoutItems.length === 0"
                  class="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <div
                    class="rounded-xl border border-dashed px-6 py-4 text-center text-sm"
                    :class="
                      schema.canvas.theme === 'ateng-light'
                        ? 'border-slate-300 text-slate-500'
                        : 'border-slate-600/70 text-slate-400'
                    "
                  >
                    画布暂无指标卡片，请从左侧点击「添加」或拖拽物料至此
                  </div>
                </div>
                <AtengGridLayout
                  v-model:layout="layoutItems"
                  :column="24"
                  :cell-height="schema.canvas.rowHeight"
                  :margin="schema.canvas.gap / 2"
                  :scale-ratio="scale"
                  :editable="true"
                  :show-grid-lines="true"
                  handle=".screen-widget-drag-handle"
                  @drop-item="handleDropItem"
                >
                  <AtengGridItem v-for="item in layoutItems" :key="item.id" :item="item">
                    <div
                      class="h-full w-full"
                      @click.stop="selectedWidgetId = String(item.id)"
                    >
                      <ScreenWidgetCard
                        :widget="item as ScreenWidgetConfig"
                        :result="previewMap[String(item.id)]"
                        :theme="schema.canvas.theme"
                        :realtime="false"
                        :loading="previewing && !previewMap[String(item.id)]"
                        :selected="selectedWidgetId === String(item.id)"
                        :editable="true"
                      />
                    </div>
                  </AtengGridItem>
                </AtengGridLayout>
              </div>
            </div>
          </template>
        </AtengScaleBox>
      </main>

      <ScreenDesignerInspector
        :selected-widget="selectedWidget"
        :metric-definition="selectedMetricDefinition"
        :canvas="schema.canvas"
        :preview-loading="previewing"
        @update-widget="handleUpdateWidget"
        @update-canvas="handleUpdateCanvas"
        @refresh-widget="handleRefreshWidget"
        @remove-widget="handleRemoveWidget"
      />
    </div>
  </section>
</template>

<style scoped>
.designer-workbench {
  background-color: var(--solid-bg-canvas);
  background-image: radial-gradient(rgba(148, 163, 184, 0.28) 1px, transparent 1px);
  background-size: 18px 18px;
}
</style>
