<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElTabPane, ElTabs } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { AI_PERMS } from '../../aiHelper';
import AiAssistantTab from '../../components/AiAssistantTab.vue';
import AiPromptTab from '../../components/AiPromptTab.vue';

/**
 * 助手与提示词双 Tab 管理页（ext/ai/assistant/index · 菜单 62300）。
 * 按权限门控动态显隐「企业助手」与「版本化提示词」两个页签。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtAiAssistant' });

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const canListAssistant = computed<boolean>(() =>
  authStore.hasPermission(AI_PERMS.ASSISTANT_LIST),
);
const canListPrompt = computed<boolean>(() => authStore.hasPermission(AI_PERMS.PROMPT_LIST));
const extensionReady = computed<boolean>(
  () => authStore.hasExtension('ai') && (canListAssistant.value || canListPrompt.value),
);

const activeTab = ref<'assistant' | 'prompt'>('assistant');

watch(
  [canListAssistant, canListPrompt],
  ([asst, prompt]) => {
    if (!asst && prompt) {
      activeTab.value = 'prompt';
    } else if (asst) {
      activeTab.value = 'assistant';
    }
  },
  { immediate: true },
);
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-ai-assistant-page" :class="pageContainerClass">
    <div
      class="flex min-h-0 flex-1 flex-col rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 pb-3 pt-2"
    >
      <el-tabs v-model="activeTab" class="flex min-h-0 flex-1 flex-col">
        <el-tab-pane v-if="canListAssistant" label="企业助手" name="assistant" class="h-full min-h-0">
          <AiAssistantTab
            :table-auto-height="tableAutoHeight"
            :table-auto-height-mode="tableAutoHeightMode"
          />
        </el-tab-pane>
        <el-tab-pane v-if="canListPrompt" label="版本化提示词" name="prompt" class="h-full min-h-0">
          <AiPromptTab
            v-if="activeTab === 'prompt'"
            :table-auto-height="tableAutoHeight"
            :table-auto-height-mode="tableAutoHeightMode"
          />
        </el-tab-pane>
      </el-tabs>
    </div>
  </section>
</template>

<style scoped></style>
