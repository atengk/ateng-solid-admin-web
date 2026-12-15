<script setup lang="ts">
import {
  CANONICAL_WIDGET_CATALOG,
  type CanonicalWidgetCatalogItem,
} from '../../workflowHelper';

/**
 * 14+3 规范表单白名单物料面板：
 * 严格排除富文本、代码编辑器、手写签名板与切片上传等非白名单控件；
 * 支持点击一键添加至画布/当前容器，并通过原生 dragstart 传递控件类型供外层画布接管投放。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowFormStencil' });

defineProps<{
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'add', item: CanonicalWidgetCatalogItem): void;
}>();

const groups: Array<{
  key: CanonicalWidgetCatalogItem['group'];
  title: string;
  desc: string;
}> = [
  { key: 'basic', title: '基础输入', desc: '10 类标准原子输入' },
  { key: 'business', title: '业务组件', desc: '字典、选人、部门与受控附件' },
  { key: 'layout', title: '布局容器', desc: '栅格与卡片（不占字段路径）' },
  { key: 'collection', title: '明细数据', desc: '单层可增删行子表' },
];

function itemsOf(groupKey: CanonicalWidgetCatalogItem['group']): CanonicalWidgetCatalogItem[] {
  return CANONICAL_WIDGET_CATALOG.filter(item => item.group === groupKey);
}

function handleDragStart(event: DragEvent, item: CanonicalWidgetCatalogItem): void {
  if (!event.dataTransfer) {
    return;
  }
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData('text/plain', item.type);
}
</script>

<template>
  <div class="wf-stencil" aria-label="规范表单物料库">
    <section v-for="group in groups" :key="group.key" class="wf-stencil-group">
      <div class="mb-1.5">
        <div class="text-xs font-semibold text-ink-primary">{{ group.title }}</div>
        <div class="text-[11px] text-ink-muted">{{ group.desc }}</div>
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="item in itemsOf(group.key)"
          :key="item.type"
          type="button"
          :draggable="!disabled"
          :disabled="disabled"
          :data-widget-type="item.type"
          class="wf-stencil-item"
          @dragstart="handleDragStart($event, item)"
          @click="emit('add', item)"
        >
          <span class="truncate text-xs font-medium text-ink-primary">{{ item.label }}</span>
          <span class="truncate font-mono text-[10px] text-ink-muted">{{ item.type }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.wf-stencil {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 12px;
}

.wf-stencil-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-surface);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.wf-stencil-item:hover:not(:disabled) {
  border-color: var(--solid-primary);
  background-color: var(--solid-primary-soft);
}

.wf-stencil-item:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
