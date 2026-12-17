<script setup lang="ts">
import { computed } from 'vue';
import type { CitationItem } from '@atengk/ai-chat-vue';
import { ElDescriptions, ElDescriptionsItem, ElTag } from 'element-plus';
import { AtengDrawer } from '@atengk/element-plus';

/**
 * 智能对话 RAG 引用来源溯源抽屉：
 * 点击回答正文下方 `[1]` 引用胶囊时弹出，展示所属知识库、文档名、切片编号、相关度得分及原文摘录。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiCitationDrawer' });

const props = defineProps<{
  /** 抽屉显隐状态。 */
  modelValue: boolean;
  /** 当前选中查看的引用条目。 */
  citation: CitationItem | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const metaKbName = computed<string>(() => {
  const val = props.citation?.metadata?.kbName;
  return typeof val === 'string' && val.trim() ? val : '-';
});

const metaDocName = computed<string>(() => {
  const val = props.citation?.metadata?.docName;
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return props.citation?.title || props.citation?.docId || '-';
});

const metaChunkId = computed<string>(() => {
  const val = props.citation?.metadata?.chunkId;
  return typeof val === 'string' || typeof val === 'number' ? String(val) : '-';
});

const formattedScore = computed<string>(() => {
  const score = props.citation?.score;
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return '-';
  }
  return score <= 1 ? `${(score * 100).toFixed(1)}%` : score.toFixed(4);
});
</script>

<template>
  <AtengDrawer
    v-model="visible"
    :title="citation ? `引用溯源 [${citation.index ?? 1}]` : '引用溯源'"
    size="480px"
    :show-footer="false"
  >
    <div v-if="citation" data-testid="ai-citation-drawer-body" class="flex flex-col gap-4">
      <el-descriptions :column="1" border size="small">
        <el-descriptions-item label="引用编号">
          <el-tag size="small" type="primary" effect="plain" class="tabular-nums">
            [{{ citation.index ?? 1 }}]
          </el-tag>
        </el-descriptions-item>
        <el-descriptions-item label="来源知识库">{{ metaKbName }}</el-descriptions-item>
        <el-descriptions-item label="来源文档">{{ metaDocName }}</el-descriptions-item>
        <el-descriptions-item label="切片编号">
          <span class="font-mono text-xs tabular-nums">{{ metaChunkId }}</span>
        </el-descriptions-item>
        <el-descriptions-item label="相关度得分">
          <span class="tabular-nums">{{ formattedScore }}</span>
        </el-descriptions-item>
      </el-descriptions>

      <section class="flex flex-col gap-2">
        <h2 class="m-0 text-sm font-medium text-ink">原文片段摘录</h2>
        <div
          class="whitespace-pre-wrap break-words rounded-[var(--solid-radius-md)] border border-border bg-subtle p-3 text-sm leading-6 text-ink-regular"
        >
          {{ citation.snippet || '暂无摘录内容' }}
        </div>
      </section>
    </div>
  </AtengDrawer>
</template>

<style scoped></style>
