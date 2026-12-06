<script setup lang="ts">
import { useRouter } from 'vue-router';
import { ElIcon } from 'element-plus';
import { Document } from '@element-plus/icons-vue';
import type { SolidSlotContext } from '@/extensions/types';

/**
 * 顶栏 `header-right` 开发期接口文档入口图标插槽（仅单体非 prod + super_admin 可见）。
 *
 * @author Ateng
 * @since 2026-12-06
 */
defineOptions({ name: 'OpenApiHeaderSlot' });

defineProps<{
  /** 由核心插槽宿主透传的只读能力上下文。 */
  context?: SolidSlotContext;
}>();

const router = useRouter();

async function handleOpenDocs(): Promise<void> {
  await router.push('/ext/openapi');
}
</script>

<template>
  <button
    type="button"
    data-testid="openapi-header-trigger"
    aria-label="接口文档"
    title="接口文档（开发期）"
    class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[var(--solid-radius-md)] border border-transparent bg-transparent text-ink-regular transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)]"
    @click="handleOpenDocs"
  >
    <el-icon :size="17">
      <Document />
    </el-icon>
  </button>
</template>
