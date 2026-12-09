<script setup lang="ts">
import BrandLogo from '@/components/BrandLogo.vue';
import { BRAND_CONFIG } from '@/config/brand';

/**
 * 登录页左侧深岩建筑感品牌画布（桌面全屏左栏 >= 960px 静止铺满）：
 * 顶部对齐右侧顶栏高度承载组合标，中区弹性居中呈现「三阶精密基座」建筑制图主视觉，
 * 底部收口钴蓝结构标识线与主副定位文案（严格使用 box-border 防止无 Preflight 下 100vh 溢出裁切）。
 *
 * @author Ateng
 * @since 2026-11-26
 */
defineOptions({ name: 'LoginBrandPanel' });
</script>

<template>
  <aside
    data-testid="login-brand-panel"
    class="solid-login-aside relative hidden box-border h-full flex-col justify-between overflow-hidden border-r border-border px-10 pb-10 min-[960px]:flex min-[1280px]:px-14 min-[1280px]:pb-12"
  >
    <div class="solid-blueprint-grid pointer-events-none absolute inset-0" aria-hidden="true" />

    <!-- 顶栏组合标：固定 h-14 与右侧 ThemeToggle 顶栏中心线对齐 -->
    <div class="relative z-10 flex h-14 shrink-0 items-center">
      <BrandLogo :size="26" tone="dark-panel" wordmark-size="lg" />
    </div>

    <!-- 中区建筑制图主视觉：flex-1 + min-h-0 弹性居中，适配常规桌面与矮屏且永不遮挡底栏文案 -->
    <div class="relative z-10 flex min-h-0 flex-1 items-center justify-center py-4">
      <svg
        v-if="BRAND_CONFIG.showLoginWatermark"
        data-testid="login-brand-watermark"
        class="pointer-events-none aspect-square max-h-full w-full max-w-[340px] min-[1280px]:max-w-[400px]"
        viewBox="0 0 360 360"
        fill="none"
        aria-hidden="true"
      >
        <rect
          class="solid-watermark-guide"
          x="24"
          y="24"
          width="312"
          height="312"
          rx="2"
          stroke-width="1"
          stroke-dasharray="3 5"
        />
        <path
          class="solid-watermark-guide"
          d="M24 316L316 24"
          stroke-width="1"
          stroke-dasharray="4 4"
        />
        <path class="solid-watermark-guide" d="M84 336H336V84" stroke-width="1" />
        <circle class="solid-watermark-guide" cx="290" cy="70" r="9" stroke-width="1" />
        <circle class="solid-watermark-node" cx="290" cy="70" r="3" />
        <path
          class="solid-watermark-accent"
          d="M132 76H268L238 128H102L132 76Z"
          stroke-width="1.2"
        />
        <path class="solid-watermark-mid" d="M108 158H292L262 210H78L108 158Z" stroke-width="1.2" />
        <path class="solid-watermark-base" d="M84 240H316L286 292H54L84 240Z" stroke-width="1.2" />
      </svg>
    </div>

    <!-- 底部定位文案：钴蓝结构标识线 + 稳重标语排版 -->
    <div class="relative z-10 max-w-[440px] shrink-0">
      <div
        class="solid-brand-accent-bar mb-4 h-[3px] w-8 rounded-[var(--solid-radius-pill)]"
        aria-hidden="true"
      />
      <h2
        class="m-0 text-[26px] font-semibold leading-[1.35] tracking-tight min-[1280px]:text-[30px]"
      >
        {{ BRAND_CONFIG.slogan }}
      </h2>
      <p
        class="solid-login-aside-sub mt-2.5 mb-0 text-[14px] leading-relaxed min-[1280px]:text-[15px]"
      >
        {{ BRAND_CONFIG.subSlogan }}
      </p>
    </div>
  </aside>
</template>

<style scoped>
.solid-login-aside {
  background-color: var(--solid-brand-panel-bg);
  color: var(--solid-brand-panel-text);
}

.solid-blueprint-grid {
  background-image:
    linear-gradient(to right, var(--solid-brand-panel-grid) 1px, transparent 1px),
    linear-gradient(to bottom, var(--solid-brand-panel-grid) 1px, transparent 1px);
  background-size: 40px 40px;
}

.solid-watermark-guide {
  stroke: var(--solid-brand-watermark-guide);
}

.solid-watermark-node {
  fill: var(--solid-brand-watermark-node);
}

.solid-watermark-accent {
  fill: var(--solid-brand-watermark-accent-fill);
  stroke: var(--solid-brand-watermark-accent-stroke);
}

.solid-watermark-mid {
  fill: var(--solid-brand-watermark-mid-fill);
  stroke: var(--solid-brand-watermark-mid-stroke);
}

.solid-watermark-base {
  fill: var(--solid-brand-watermark-base-fill);
  stroke: var(--solid-brand-watermark-base-stroke);
}

.solid-brand-accent-bar {
  background-color: var(--solid-brand-panel-dot);
}

.solid-login-aside-sub {
  color: var(--solid-brand-panel-text-secondary);
}
</style>
