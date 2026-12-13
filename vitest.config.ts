import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

/**
 * Vitest 离线单元测试配置（依托 happy-dom 与 tests/setup.ts 确定性隔离基线）。
 *
 * @author Ateng
 * @since 2026-11-19
 */
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    // 限制并发 Worker 数量并放宽单测超时，避免多核本地全量挂载 Element Plus 时因冷启动争用导致超时抖动
    maxWorkers: 4,
    testTimeout: 30_000,
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.{test,spec}.{ts,js}', 'src/**/*.{test,spec}.{ts,js}'],
    server: {
      deps: {
        // 内联 Element Plus、async-validator 与 gridstack，避免 Vitest 外部化读取无扩展名 ESM/CJS 入口导致解析失败
        inline: [/element-plus/, /async-validator/, /gridstack/, /@atengk\/grid-layout-vue/],
      },
    },
  },
});
