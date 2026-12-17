<script setup lang="ts">
import { computed } from 'vue';
import type { SolidSlotTarget } from './types';
import { useResolvedExtensionSlots } from './useExtensionSlots';

/**
 * 轻量异步扩展插槽宿主组件（仅用于 `login-header-right`、`login-extra`、`header-right` 与 `oper-log-detail` 核心壳位）。
 * `login-tab`、`login-challenge` 与 `profile-tab` 由各自宿主视图内联容器渲染，以保持原生表单控制与状态协同语义。
 * 当后端未启用匹配扩展时完全不渲染容器节点与异步组件，实现零视觉与请求残留。
 *
 * @author Ateng
 * @since 2026-12-03
 */
defineOptions({ name: 'SolidSlotOutlet' });

const OUTLET_STYLE_MAP: Record<
  Exclude<SolidSlotTarget, 'login-tab' | 'login-challenge' | 'profile-tab'>,
  string
> = {
  'login-header-right': 'flex shrink-0 items-center gap-2',
  'login-extra': 'mt-4 flex flex-col gap-3',
  'header-right': 'flex shrink-0 items-center gap-2',
  'oper-log-detail': 'flex flex-col gap-3',
};

const OUTLET_TESTID_MAP: Record<
  Exclude<SolidSlotTarget, 'login-tab' | 'login-challenge' | 'profile-tab'>,
  string
> = {
  'login-header-right': 'extension-slot-login-header-right',
  'login-extra': 'extension-slot-login-extra',
  'header-right': 'extension-slot-header-right',
  'oper-log-detail': 'extension-slot-oper-log-detail',
};

const props = defineProps<{
  /**
   * 挂载目标壳位标识（`login-tab`、`login-challenge` 与 `profile-tab` 由各自宿主视图内联渲染）
   */
  target: Exclude<SolidSlotTarget, 'login-tab' | 'login-challenge' | 'profile-tab'>;
  /**
   * 由核心宿主透传给扩展组件的只读上下文附带属性
   */
  slotProps?: Record<string, unknown>;
}>();

const { slotContext, resolvedSlots, getSlotComponent } = useResolvedExtensionSlots(
  () => props.target,
);

const outletClass = computed<string>(() => OUTLET_STYLE_MAP[props.target]);
const outletTestId = computed<string>(() => OUTLET_TESTID_MAP[props.target]);
</script>

<template>
  <div v-if="resolvedSlots.length > 0" :data-testid="outletTestId" :class="outletClass">
    <component
      :is="getSlotComponent(slot)"
      v-for="slot in resolvedSlots"
      :key="`${slot.moduleId}:${slot.target}:${slot.key}`"
      :context="slotContext"
      v-bind="slotProps"
    />
  </div>
</template>
