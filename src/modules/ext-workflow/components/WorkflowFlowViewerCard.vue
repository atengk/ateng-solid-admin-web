<script setup lang="ts">
import { computed } from 'vue';
import '@atengk/flow-vue/style.css';
import {
  AtengFlowViewer,
  STATUS_TEXT_MAP,
  type ExecutionStatus,
} from '@atengk/flow-vue/viewer';
import type { ProcessGraph, WorkflowTaskHistoryVO } from '../api/types';
import { buildFlowStatusMap, toFlowGraph } from '../workflowHelper';

/**
 * 轻量运行态流程图只读追踪卡片（仅消费 @atengk/flow-vue/viewer 子路径）。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowFlowViewerCard' });

const props = withDefaults(
  defineProps<{
    graph?: ProcessGraph | null;
    nodeStatusMap?: Record<string, string> | null;
    histories?: readonly WorkflowTaskHistoryVO[] | null;
    height?: string;
    focusActiveNode?: boolean;
  }>(),
  {
    graph: null,
    nodeStatusMap: null,
    histories: null,
    height: '380px',
    focusActiveNode: true,
  },
);

const flowGraph = computed(() => toFlowGraph(props.graph));
const statusMap = computed(() =>
  buildFlowStatusMap(props.nodeStatusMap, props.histories, props.graph),
);

const legendItems: Array<{ key: ExecutionStatus; label: string; dotClass: string }> = [
  { key: 'completed', label: STATUS_TEXT_MAP.completed ?? '已完成', dotClass: 'is-completed' },
  { key: 'processing', label: STATUS_TEXT_MAP.processing ?? '审批中', dotClass: 'is-processing' },
  { key: 'rejected', label: STATUS_TEXT_MAP.rejected ?? '驳回/退回', dotClass: 'is-rejected' },
  { key: 'terminated', label: STATUS_TEXT_MAP.terminated ?? '已终止', dotClass: 'is-terminated' },
  { key: 'pending', label: STATUS_TEXT_MAP.pending ?? '待流转', dotClass: 'is-pending' },
];
</script>

<template>
  <div class="wf-viewer-card">
    <div class="wf-viewer-legend" aria-label="流程状态图例">
      <span v-for="item in legendItems" :key="item.key" class="wf-legend-item">
        <span :class="['wf-legend-dot', item.dotClass]" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </span>
    </div>

    <div v-if="flowGraph.nodes.length === 0" class="wf-viewer-empty">
      暂无可预览的流程图定义
    </div>
    <AtengFlowViewer
      v-else
      :model-value="flowGraph"
      :status-map="statusMap"
      :focus-active-node="focusActiveNode"
      :wheel-zoom-guard="true"
      :show-mini-toolbar="true"
      :height="height"
    />
  </div>
</template>

<style scoped>
.wf-viewer-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border: 1px solid var(--solid-border);
  border-radius: var(--solid-radius-lg);
  background-color: var(--solid-bg-surface);
  overflow: hidden;
}

.wf-viewer-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--solid-border-light);
  background-color: var(--solid-bg-subtle);
  font-size: 12px;
  color: var(--solid-text-secondary);
}

.wf-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.wf-legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
}

.wf-legend-dot.is-completed {
  background-color: var(--solid-success);
}

.wf-legend-dot.is-processing {
  background-color: var(--solid-primary);
}

.wf-legend-dot.is-rejected {
  background-color: var(--solid-danger);
}

.wf-legend-dot.is-terminated {
  background-color: var(--solid-info);
}

.wf-legend-dot.is-pending {
  background-color: var(--solid-warning);
}

.wf-viewer-empty {
  padding: 40px 16px;
  text-align: center;
  font-size: 13px;
  color: var(--solid-text-muted);
}
</style>
