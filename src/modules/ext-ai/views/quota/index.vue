<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElTabPane, ElTabs } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { AI_PERMS } from '../../aiHelper';
import AiAuditLogTab from '../../components/AiAuditLogTab.vue';
import AiQuotaPolicyTab from '../../components/AiQuotaPolicyTab.vue';

/**
 * 配额与审计双 Tab 管理页（ext/ai/quota/index · 菜单 62500）。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtAiQuota' });

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const canListQuota = computed<boolean>(() => authStore.hasPermission(AI_PERMS.QUOTA_LIST));
const canListAudit = computed<boolean>(() => authStore.hasPermission(AI_PERMS.AUDIT_LIST));
const extensionReady = computed<boolean>(
  () => authStore.hasExtension('ai') && (canListQuota.value || canListAudit.value),
);

const activeTab = ref<'policy' | 'audit'>('policy');

watch(
  [canListQuota, canListAudit],
  ([quota, audit]) => {
    if (!quota && audit) {
      activeTab.value = 'audit';
    } else if (quota) {
      activeTab.value = 'policy';
    }
  },
  { immediate: true },
);
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-ai-quota-page" :class="pageContainerClass">
    <div
      class="flex min-h-0 flex-1 flex-col rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 pb-3 pt-2"
    >
      <el-tabs v-model="activeTab" class="flex min-h-0 flex-1 flex-col">
        <el-tab-pane v-if="canListQuota" label="双层配额策略" name="policy" class="h-full min-h-0">
          <AiQuotaPolicyTab
            :table-auto-height="tableAutoHeight"
            :table-auto-height-mode="tableAutoHeightMode"
          />
        </el-tab-pane>
        <el-tab-pane v-if="canListAudit" label="只读脱敏审计" name="audit" class="h-full min-h-0">
          <AiAuditLogTab
            v-if="activeTab === 'audit'"
            :table-auto-height="tableAutoHeight"
            :table-auto-height-mode="tableAutoHeightMode"
          />
        </el-tab-pane>
      </el-tabs>
    </div>
  </section>
</template>

<style scoped></style>
