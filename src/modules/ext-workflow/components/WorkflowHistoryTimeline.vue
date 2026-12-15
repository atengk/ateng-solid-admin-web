<script setup lang="ts">
import { ElEmpty, ElTag, ElTimeline, ElTimelineItem } from 'element-plus';
import type { WorkflowTaskHistoryVO } from '../api/types';
import { resolveActionLabel } from '../workflowHelper';

/**
 * 不可变审批流转历史时间线组件。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'WorkflowHistoryTimeline' });

defineProps<{
  histories: readonly WorkflowTaskHistoryVO[];
}>();

function resolveTimelineType(
  actionType?: string | null,
): 'primary' | 'success' | 'warning' | 'danger' | 'info' {
  switch ((actionType ?? '').toUpperCase()) {
    case 'APPROVE':
    case 'AUTO_PASS':
    case 'START':
    case 'RESUBMIT':
      return 'success';
    case 'REJECT':
    case 'AUTO_REJECT':
    case 'ADMIN_TERMINATE':
      return 'danger';
    case 'RETURN':
      return 'warning';
    case 'TRANSFER':
    case 'ADMIN_REASSIGN':
      return 'primary';
    default:
      return 'info';
  }
}
</script>

<template>
  <div class="wf-timeline-wrap">
    <el-empty v-if="histories.length === 0" description="暂无审批流转记录" :image-size="64" />
    <el-timeline v-else>
      <el-timeline-item
        v-for="item in histories"
        :key="item.id"
        :type="resolveTimelineType(item.actionType)"
        :timestamp="item.operateTime || '-'"
        placement="top"
      >
        <div class="wf-timeline-card">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium text-ink-primary">
                {{ item.nodeName || item.nodeId || '流程操作' }}
              </span>
              <el-tag :type="resolveTimelineType(item.actionType)" size="small" effect="light">
                {{ item.actionLabel || resolveActionLabel(item.actionType) }}
              </el-tag>
            </div>
            <span class="text-xs text-ink-secondary">
              操作人：{{ item.operatorName || (item.operatorId ? `#${item.operatorId}` : '系统') }}
            </span>
          </div>

          <div v-if="item.targetUserName || item.targetUserId" class="mt-1 text-xs text-ink-secondary">
            目标人：{{ item.targetUserName || `#${item.targetUserId}` }}
          </div>
          <div v-if="item.targetNodeId" class="mt-1 text-xs text-ink-secondary">
            目标节点：<span class="font-mono">{{ item.targetNodeId }}</span>
          </div>
          <div v-if="item.comment" class="wf-timeline-comment">
            {{ item.comment }}
          </div>
        </div>
      </el-timeline-item>
    </el-timeline>
  </div>
</template>

<style scoped>
.wf-timeline-wrap {
  padding: 4px 2px;
}

.wf-timeline-card {
  padding: 8px 12px;
  border: 1px solid var(--solid-border-light);
  border-radius: var(--solid-radius-md);
  background-color: var(--solid-bg-subtle);
}

.wf-timeline-comment {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--solid-border);
  font-size: 13px;
  color: var(--solid-text-regular);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
