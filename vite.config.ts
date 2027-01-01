import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { BRAND_CONFIG, THEME_MODE_STORAGE_KEY } from './src/config/brand';

const LOCAL_PROXY_HOSTS = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);

/**
 * 判断代理目标是否需要覆写 Host 头。
 * 指向本机后端时保留浏览器原始 Host，使单体/网关与 WebSocket 同源校验一致，避免本地联调触发 CORS 403。
 */
function shouldChangeProxyOrigin(target: string): boolean {
  try {
    const { hostname } = new URL(target);
    return !LOCAL_PROXY_HOSTS.has(hostname.toLowerCase());
  } catch {
    return true;
  }
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 将实例品牌单一真源同步注入 HTML 入口，保持标题、摘要与防闪烁主题存储键零漂移。
 */
function createBrandHtmlPlugin(appTitle: string): Plugin {
  return {
    name: 'brand-html-inject',
    transformIndexHtml(html: string): string {
      return html
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtmlText(appTitle)}</title>`)
        .replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
          `<meta\n      name="description"\n      content="${escapeHtmlAttribute(BRAND_CONFIG.metaDescription)}"\n    />`,
        )
        .replace(
          /localStorage\.getItem\((['"])[^'"]+\1\)/,
          `localStorage.getItem(${JSON.stringify(THEME_MODE_STORAGE_KEY)})`,
        );
    },
  };
}

/**
 * Vite 6 构建与本地开发代理配置（集成 TailwindCSS v4 无 Preflight、直通 /admin 代理与底座分包）。
 *
 * @author Ateng
 * @since 2026-11-19
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const webPort = Number(env.VITE_PORT || 28000);
  const proxyTarget = env.VITE_PROXY_TARGET || 'http://127.0.0.1:28100';
  const proxyChangeOrigin = shouldChangeProxyOrigin(proxyTarget);
  const appTitle = env.VITE_APP_TITLE || BRAND_CONFIG.appTitle;
  const adminProxy = {
    '/admin/ext/notice/stream': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 1_800_000,
      proxyTimeout: 1_800_000,
    },
    // === EXT:SCREEN_PROXY:START ===
    '/admin/ext/screen/ws': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      ws: true,
      timeout: 3_600_000,
      proxyTimeout: 3_600_000,
    },
    '/public/ext/screen/ws': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      ws: true,
      timeout: 3_600_000,
      proxyTimeout: 3_600_000,
    },
    '/public/ext/screen': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 60_000,
      proxyTimeout: 60_000,
    },
    // === EXT:SCREEN_PROXY:END ===
    // === EXT:AI_PROXY:START ===
    '/admin/ext/ai/chat/stream': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 300_000,
      proxyTimeout: 300_000,
    },
    // === EXT:AI_PROXY:END ===
    // === EXT:I18N_PROXY:START ===
    '/public/ext/i18n': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    // === EXT:I18N_PROXY:END ===
    // === EXT:JOB_PROXY:START ===
    '/admin/ext/job/console/ateng-job/api/v1/executions': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 1_800_000,
      proxyTimeout: 1_800_000,
    },
    '/admin/ext/job/console': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 120_000,
      proxyTimeout: 120_000,
    },
    // === EXT:JOB_PROXY:END ===
    '/admin': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 120_000,
      proxyTimeout: 120_000,
    },
    '/storage/local/download': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 60_000,
      proxyTimeout: 60_000,
    },
    // === EXT:SSO_SERVER_PROXY:START ===
    '/.well-known': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/oauth2': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    // === EXT:SSO_SERVER_PROXY:END ===
    // === EXT:OPENAPI_PROXY:START ===
    '/swagger-ui': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/v3/api-docs': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/docs': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/doc': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/webjars': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    '/swagger-resources': {
      target: proxyTarget,
      changeOrigin: proxyChangeOrigin,
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
    // === EXT:OPENAPI_PROXY:END ===
  };

  return {
    plugins: [vue(), tailwindcss(), createBrandHtmlPlugin(appTitle)],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: true,
      port: webPort,
      proxy: adminProxy,
    },
    preview: {
      host: true,
      port: webPort,
      proxy: adminProxy,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) {
              return undefined;
            }
            if (id.includes('/node_modules/element-plus/') || id.includes('/node_modules/@element-plus/')) {
              return 'vendor-element-plus';
            }
            // === EXT:SCREEN_PROXY:START ===
            if (
              id.includes('/node_modules/gridstack/') ||
              id.includes('/node_modules/@atengk/grid-layout-vue/') ||
              id.includes('/node_modules/@atengk/echarts-vue/') ||
              id.includes('/node_modules/echarts/') ||
              id.includes('/node_modules/zrender/')
            ) {
              return undefined;
            }
            // === EXT:SCREEN_PROXY:END ===
            // === EXT:WORKFLOW_CHUNK:START ===
            if (
              id.includes('/node_modules/@atengk/flow-vue/') ||
              id.includes('/node_modules/@atengk/form-designer-vue/') ||
              id.includes('/node_modules/@logicflow/') ||
              id.includes('/node_modules/sortablejs/')
            ) {
              return undefined;
            }
            // === EXT:WORKFLOW_CHUNK:END ===
            // === EXT:DOCUMENT_CHUNK:START ===
            if (
              id.includes('/node_modules/@atengk/file-viewer-vue/') ||
              id.includes('/node_modules/@atengk/print-vue/') ||
              id.includes('/node_modules/@file-viewer/') ||
              id.includes('/node_modules/pdfjs-dist/') ||
              id.includes('/node_modules/html2canvas/') ||
              id.includes('/node_modules/jspdf/') ||
              id.includes('/node_modules/print-js/')
            ) {
              return undefined;
            }
            // === EXT:DOCUMENT_CHUNK:END ===
            // === EXT:AI_CHUNK:START ===
            if (
              id.includes('/node_modules/@atengk/ai-chat-vue/') ||
              id.includes('/node_modules/markdown-it/') ||
              id.includes('/node_modules/katex/') ||
              id.includes('/node_modules/prismjs/')
            ) {
              return undefined;
            }
            // === EXT:AI_CHUNK:END ===
            // === EXT:JOB_CHUNK:START ===
            if (id.includes('/node_modules/@atengk/job-embed/')) {
              return undefined;
            }
            // === EXT:JOB_CHUNK:END ===
            if (id.includes('/node_modules/@atengk/')) {
              return 'vendor-ateng-ui';
            }
            if (
              id.includes('/node_modules/vue/') ||
              id.includes('/node_modules/@vue/') ||
              id.includes('/node_modules/vue-router/') ||
              id.includes('/node_modules/pinia/')
            ) {
              return 'vendor-vue';
            }
            return 'vendor-misc';
          },
        },
      },
    },
  };
});
