<script setup lang="ts">
import { computed } from 'vue';

/**
 * 七大主流社交登录平台轻量 SVG 徽标组件（严格继承 `currentColor`，零硬编码 Hex 色值）。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'SocialProviderIcon' });

const props = defineProps<{
  /**
   * 渠道配置或元数据指定的图标键
   */
  icon?: string;
  /**
   * 平台协议类型枚举（如 WECOM/DINGTALK/FEISHU/WECHAT_OPEN/GITHUB/GITEE/OIDC）
   */
  providerType?: string;
}>();

const resolvedIconKey = computed<string>(() => {
  const candidate = (props.icon || props.providerType || '').trim().toLowerCase();
  if (candidate === 'wechat' || candidate === 'wechat-open' || candidate === 'wechat_open') {
    return 'wechat_open';
  }
  return candidate;
});
</script>

<template>
  <svg
    v-if="resolvedIconKey === 'github'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path
      d="M12 2C6.48 2 2 6.59 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-1.05-.01-1.91-2.51.47-3.16-.63-3.36-1.21-.11-.29-.6-1.21-1.02-1.45-.35-.19-.85-.67-.01-.68.79-.01 1.35.74 1.54 1.05.9 1.55 2.34 1.11 2.91.85.09-.67.35-1.11.64-1.37-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.31.1-2.72 0 0 .84-.27 2.75 1.05A9.3 9.3 0 0 1 12 6.92c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.46.1 2.72.64.72 1.03 1.62 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.93.68 1.88 0 1.36-.01 2.45-.01 2.79 0 .27.18.59.69.49A10.26 10.26 0 0 0 22 12.25C22 6.59 17.52 2 12 2Z"
    />
  </svg>

  <svg
    v-else-if="resolvedIconKey === 'gitee'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path
      d="M11.984 2C6.47 2 2 6.47 2 11.984 2 17.5 6.47 21.97 11.984 21.97 17.5 21.97 21.97 17.5 21.97 11.984 21.97 6.47 17.5 2 11.984 2Zm4.75 15.6H8.62a.87.87 0 0 1-.87-.87v-6.48a2.6 2.6 0 0 1 2.6-2.6h6.38a.65.65 0 0 1 .65.65v1.3a.65.65 0 0 1-.65.65h-6.38v1.95h5.08a.65.65 0 0 1 .65.65v1.3a.65.65 0 0 1-.65.65h-5.08v.9h6.38a.65.65 0 0 1 .65.65v.6a.65.65 0 0 1-.65.65Z"
    />
  </svg>

  <svg
    v-else-if="resolvedIconKey === 'wecom'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M9.5 16.5C5.9 16.5 3 13.8 3 10.5S5.9 4.5 9.5 4.5s6.5 2.7 6.5 6" />
    <path d="M7 16.2 4.5 19l.7-3.4" />
    <rect x="12" y="11" width="9" height="7" rx="2.5" />
    <path d="M16.5 18v2l-2.2-2" />
  </svg>

  <svg
    v-else-if="resolvedIconKey === 'dingtalk'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9.5" />
    <path d="M8 9.2c2.5 1 5.8 1.3 8.8 1.1l-2.9 3.2h2.2l-4.2 4.7.8-3.4H10l1.1-2.1L8 9.2Z" />
  </svg>

  <svg
    v-else-if="resolvedIconKey === 'feishu'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M4 5.5 19.5 4 14 14.5 9.5 12 4 5.5Z" />
    <path d="M9.5 12 11 20l3-5.5" />
  </svg>

  <svg
    v-else-if="resolvedIconKey === 'wechat_open'"
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M9.2 15.5c-3.4 0-6.2-2.4-6.2-5.3S5.8 5 9.2 5s6.2 2.4 6.2 5.2" />
    <path d="M6.4 15.1 4.4 17.5l.6-2.9" />
    <ellipse cx="15.8" cy="14.5" rx="5.2" ry="4.3" />
    <path d="M18.2 18.2 19.8 20l-.5-2.1" />
  </svg>

  <svg
    v-else
    class="h-4 w-4 shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 3 4.5 6.2v5.4c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6.2L12 3Z" />
    <circle cx="12" cy="11.5" r="2.5" />
  </svg>
</template>
