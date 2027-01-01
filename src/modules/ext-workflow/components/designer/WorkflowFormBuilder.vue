<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import '@atengk/form-designer-vue/style.css';
import {
  AtengFormCanvas,
  AtengFormDesignerToolbar,
  AtengFormOutlineTree,
  AtengFormPropertyPanel,
  createDefaultWidget,
  useFormDesigner,
  type FormSchema,
  type FormWidget,
} from '@atengk/form-designer-vue';
import {
  ElButton,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElSwitch,
} from 'element-plus';
import { Delete, Plus } from '@element-plus/icons-vue';
import { getWorkflowFormRegistry } from '../../form/workflowFormRegistry';
import WorkflowRuntimeForm from '../../form/WorkflowRuntimeForm.vue';
import {
  CANONICAL_CONTAINER_WIDGET_SET,
  CANONICAL_LEAF_WIDGET_SET,
  type CanonicalWidgetCatalogItem,
  sanitizeModelKey,
} from '../../workflowHelper';
import WorkflowFormStencil from './WorkflowFormStencil.vue';

/**
 * 14+3 规范表单可视化构建器（仅在全屏设计器异步 chunk 中引入根入口）。
 * 自动清洗新建控件 modelKey 防横线违反后端校验正则，并在属性区补充业务扩展参数（字典编码、多选、附件限制与选项编辑）。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowFormBuilder' });

const props = defineProps<{
  schema: FormSchema;
}>();

const emit = defineEmits<{
  (e: 'update:schema', value: FormSchema): void;
}>();

const registry = getWorkflowFormRegistry();
const leftTab = ref<'stencil' | 'outline'>('stencil');
const isPreviewMode = ref(false);
const previewData = ref<Record<string, unknown>>({});
let syncingFromParent = false;

const designer = useFormDesigner({
  initialSchema: props.schema,
  onSchemaChange: next => {
    if (!syncingFromParent) {
      emit('update:schema', next);
    }
  },
});

const {
  schema: innerSchema,
  activeWidgetId,
  activeWidget,
  viewport,
  canUndo,
  canRedo,
  selectWidget,
  selectParentWidget,
  addWidget,
  removeWidget,
  moveWidget,
  updateWidget,
  copyWidget,
  clearWidgets,
  undo,
  redo,
  setViewport,
  setSchema,
  validateDrop,
} = designer;

watch(
  () => props.schema,
  next => {
    if (next === innerSchema.value) {
      return;
    }
    syncingFromParent = true;
    setSchema(next);
    syncingFromParent = false;
  },
);

const OPTION_WIDGET_TYPES = new Set(['select', 'radio', 'checkbox']);

const editableOptions = computed<Array<{ label: string; value: string }>>(() => {
  const raw = activeWidget.value?.props?.options;
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map(item => {
    const rec = item as { label?: unknown; value?: unknown };
    return {
      label: String(rec.label ?? ''),
      value: String(rec.value ?? ''),
    };
  });
});

function buildCanonicalWidget(
  type: string,
  meta?: Partial<CanonicalWidgetCatalogItem>,
): FormWidget | null {
  if (!CANONICAL_LEAF_WIDGET_SET.has(type) && !CANONICAL_CONTAINER_WIDGET_SET.has(type)) {
    ElMessage.warning(`控件类型「${type}」不在 14+3 规范白名单内`);
    return null;
  }
  const widget = createDefaultWidget(type, {
    label: meta?.label,
    isContainer: meta?.isContainer ?? (type === 'grid' || type === 'card'),
    isCollection: meta?.isCollection ?? type === 'subform',
    containerType:
      meta?.containerType ??
      (type === 'subform' ? 'data' : type === 'grid' || type === 'card' ? 'layout' : undefined),
  });
  widget.type = type;
  if (type === 'grid' || type === 'card') {
    widget.modelKey = undefined;
  } else {
    widget.modelKey = sanitizeModelKey(widget.modelKey || widget.id, type === 'subform' ? 'items' : type);
  }
  if (type === 'date-range') {
    widget.props = { valueFormat: 'YYYY-MM-DD', pickerType: 'daterange' };
  } else if (type === 'dict-select') {
    widget.props = { dictCode: '', multiple: false };
  } else if (type === 'user-picker' || type === 'dept-picker') {
    widget.props = { multiple: false };
  } else if (type === 'file-upload') {
    widget.props = { limit: 5 };
  }
  return widget;
}

function resolveTargetParentId(): string | null {
  const cur = activeWidget.value;
  if (cur && (cur.isContainer || cur.type === 'grid' || cur.type === 'card' || cur.type === 'subform')) {
    return cur.id;
  }
  return null;
}

function handleStencilAdd(item: CanonicalWidgetCatalogItem, targetParentId?: string | null, index?: number): void {
  const widget = buildCanonicalWidget(item.type, item);
  if (!widget) {
    return;
  }
  const parentId = targetParentId !== undefined ? targetParentId : resolveTargetParentId();
  if (parentId && widget.type === 'subform') {
    const parentCheck = validateDrop(widget, parentId);
    if (!parentCheck.allowed) {
      ElMessage.warning(parentCheck.reason || '明细子表仅支持单层嵌套');
      return;
    }
  }
  const ok = addWidget(widget, parentId, index);
  if (ok) {
    selectWidget(widget.id);
    emit('update:schema', innerSchema.value);
  }
}

function handleCanvasAddWidget(type: string, targetParentId: string | null, index?: number): void {
  handleStencilAdd({ type, label: type, group: 'basic', description: '' }, targetParentId, index);
}

function handleCanvasDrop(event: DragEvent): void {
  const widgetType = event.dataTransfer?.getData('text/plain')?.trim();
  if (!widgetType) {
    return;
  }
  handleStencilAdd({ type: widgetType, label: widgetType, group: 'basic', description: '' });
}

function handleSortWidget(parentId: string | null, oldIndex: number, newIndex: number): void {
  const list = parentId
    ? findChildren(innerSchema.value.widgetList, parentId)
    : innerSchema.value.widgetList;
  const target = list?.[oldIndex];
  if (target) {
    moveWidget(target.id, parentId, newIndex);
    emit('update:schema', innerSchema.value);
  }
}

function findChildren(nodes: readonly FormWidget[], parentId: string): FormWidget[] | undefined {
  for (const node of nodes) {
    if (node.id === parentId) {
      return node.children;
    }
    if (node.children?.length) {
      const found = findChildren(node.children, parentId);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function handleUpdateWidget(patch: Partial<FormWidget>, debounced = true): void {
  if (!activeWidget.value) {
    return;
  }
  const nextPatch = { ...patch };
  if (typeof nextPatch.modelKey === 'string') {
    nextPatch.modelKey = sanitizeModelKey(nextPatch.modelKey, activeWidget.value.type);
  }
  updateWidget(activeWidget.value.id, nextPatch, debounced);
  emit('update:schema', innerSchema.value);
}

function handleUpdateFormConfig(patch: Record<string, unknown>): void {
  innerSchema.value.formConfig = {
    ...(innerSchema.value.formConfig ?? {}),
    ...patch,
  };
  emit('update:schema', innerSchema.value);
}

function updateWidgetProp(
  widget: FormWidget,
  updateProperty: (k: string, v: unknown) => void,
  key: string,
  value: unknown,
): void {
  updateProperty(key, value);
  updateWidget(
    widget.id,
    { props: { ...(widget.props ?? {}), [key]: value } },
    false,
  );
  emit('update:schema', innerSchema.value);
}

function addOption(widget: FormWidget, updateProperty: (k: string, v: unknown) => void): void {
  const next = [
    ...editableOptions.value,
    { label: `选项${editableOptions.value.length + 1}`, value: `OPT_${editableOptions.value.length + 1}` },
  ];
  updateWidgetProp(widget, updateProperty, 'options', next);
}

function removeOption(
  widget: FormWidget,
  updateProperty: (k: string, v: unknown) => void,
  index: number,
): void {
  const next = editableOptions.value.filter((_, idx) => idx !== index);
  updateWidgetProp(widget, updateProperty, 'options', next);
}

function patchOption(
  widget: FormWidget,
  updateProperty: (k: string, v: unknown) => void,
  index: number,
  field: 'label' | 'value',
  value: string,
): void {
  const next = editableOptions.value.map((opt, idx) =>
    idx === index ? { ...opt, [field]: value } : opt,
  );
  updateWidgetProp(widget, updateProperty, 'options', next);
}

function handleRename(id: string, label: string): void {
  updateWidget(id, { label }, false);
  emit('update:schema', innerSchema.value);
}
</script>

<template>
  <div class="wf-form-builder">
    <AtengFormDesignerToolbar
      :viewport="viewport"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :is-preview-mode="isPreviewMode"
      :is-fullscreen="false"
      @set-viewport="setViewport"
      @undo="undo"
      @redo="redo"
      @clear="clearWidgets"
      @toggle-preview="isPreviewMode = !isPreviewMode"
    />

    <div class="wf-form-builder-body">
      <aside class="wf-builder-left">
        <div class="flex border-b border-border-subtle p-1.5 gap-1">
          <button
            type="button"
            :class="['wf-side-tab', leftTab === 'stencil' && 'is-active']"
            @click="leftTab = 'stencil'"
          >
            规范物料 (14+3)
          </button>
          <button
            type="button"
            :class="['wf-side-tab', leftTab === 'outline' && 'is-active']"
            @click="leftTab = 'outline'"
          >
            大纲 ({{ innerSchema.widgetList.length }})
          </button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <WorkflowFormStencil v-if="leftTab === 'stencil'" @add="handleStencilAdd" />
          <div v-else class="p-2">
            <AtengFormOutlineTree
              :widgets="innerSchema.widgetList"
              :active-widget-id="activeWidgetId"
              @select="selectWidget"
              @remove="removeWidget"
              @copy="copyWidget"
              @rename="handleRename"
            />
          </div>
        </div>
      </aside>

      <main class="wf-builder-center" @dragover.prevent @drop.prevent="handleCanvasDrop">
        <div v-if="isPreviewMode" class="mx-auto max-w-2xl rounded-lg border border-border bg-surface p-6">
          <h3 class="mt-0 mb-4 text-base font-semibold text-ink-primary">表单填报预览</h3>
          <WorkflowRuntimeForm v-model:form-data="previewData" :schema="innerSchema" />
        </div>
        <AtengFormCanvas
          v-else
          :schema="innerSchema"
          :active-widget-id="activeWidgetId"
          :viewport="viewport"
          :validate-drop="validateDrop"
          @select-widget="selectWidget"
          @select-parent="selectParentWidget"
          @add-widget="handleCanvasAddWidget"
          @remove-widget="removeWidget"
          @copy-widget="copyWidget"
          @move-widget="moveWidget"
          @sort-widget="handleSortWidget"
        />
      </main>

      <AtengFormPropertyPanel
        class="wf-builder-right"
        :active-widget="activeWidget"
        :form-config="innerSchema.formConfig"
        :registry="registry"
        @update-widget="handleUpdateWidget"
        @update-form-config="handleUpdateFormConfig"
      >
        <template #custom-property="{ widget, updateProperty }">
          <el-form label-position="top" size="small" class="space-y-2 border-t border-border-subtle pt-3">
            <el-form-item v-if="widget.type !== 'grid' && widget.type !== 'card'" label="字段键（modelKey）">
              <el-input
                :model-value="widget.modelKey"
                placeholder="仅英文字母、数字与下划线"
                @update:model-value="val => handleUpdateWidget({ modelKey: val }, false)"
              />
            </el-form-item>

            <el-form-item v-if="widget.type === 'dict-select'" label="系统字典/枚举编码">
              <el-input
                :model-value="String(widget.props?.dictCode ?? '')"
                placeholder="如 ext_wf_expense_category"
                @update:model-value="val => updateWidgetProp(widget, updateProperty, 'dictCode', val)"
              />
            </el-form-item>

            <el-form-item
              v-if="['dict-select', 'user-picker', 'dept-picker', 'select'].includes(widget.type)"
              label="允许多选"
            >
              <el-switch
                :model-value="Boolean(widget.props?.multiple)"
                @update:model-value="val => updateWidgetProp(widget, updateProperty, 'multiple', val)"
              />
            </el-form-item>

            <template v-if="widget.type === 'file-upload'">
              <el-form-item label="最大文件数量">
                <el-input-number
                  :model-value="Number(widget.props?.limit ?? 5)"
                  :min="1"
                  :max="20"
                  @update:model-value="val => updateWidgetProp(widget, updateProperty, 'limit', val)"
                />
              </el-form-item>
              <el-form-item label="允许扩展名（逗号分隔）">
                <el-input
                  :model-value="String(widget.props?.accept ?? '')"
                  placeholder=".pdf,.png,.jpg,.xlsx"
                  @update:model-value="val => updateWidgetProp(widget, updateProperty, 'accept', val)"
                />
              </el-form-item>
            </template>

            <template v-if="OPTION_WIDGET_TYPES.has(widget.type)">
              <div class="text-xs font-semibold text-ink-secondary">选项配置</div>
              <div
                v-for="(opt, idx) in editableOptions"
                :key="idx"
                class="flex items-center gap-1.5"
              >
                <el-input
                  :model-value="opt.label"
                  placeholder="标签"
                  @update:model-value="val => patchOption(widget, updateProperty, idx, 'label', val)"
                />
                <el-input
                  :model-value="opt.value"
                  placeholder="值"
                  @update:model-value="val => patchOption(widget, updateProperty, idx, 'value', val)"
                />
                <el-button
                  type="danger"
                  link
                  :icon="Delete"
                  aria-label="删除选项"
                  @click="removeOption(widget, updateProperty, idx)"
                />
              </div>
              <el-button
                size="small"
                plain
                :icon="Plus"
                class="w-full"
                @click="addOption(widget, updateProperty)"
              >
                添加选项
              </el-button>
            </template>
          </el-form>
        </template>
      </AtengFormPropertyPanel>
    </div>
  </div>
</template>

<style scoped>
.wf-form-builder {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background-color: var(--solid-bg-canvas);
}

.wf-form-builder-body {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr) 310px;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.wf-builder-left,
.wf-builder-right {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  background-color: var(--solid-bg-surface);
  border-color: var(--solid-border);
}

.wf-builder-left {
  border-right: 1px solid var(--solid-border);
}

.wf-builder-right {
  border-left: 1px solid var(--solid-border);
}

.wf-builder-center {
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}

.wf-side-tab {
  flex: 1;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--solid-radius-sm);
  background-color: transparent;
  font-size: 12px;
  font-weight: 500;
  color: var(--solid-text-secondary);
  cursor: pointer;
}

.wf-side-tab.is-active {
  background-color: var(--solid-primary-soft);
  color: var(--solid-primary);
  font-weight: 600;
}
</style>
