<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  ElAlert,
  ElButton,
  ElIcon,
  ElSkeleton,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { CopyDocument, Key, Refresh, Warning } from '@element-plus/icons-vue';
import { AtengCodeView } from '@atengk/element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAppStore } from '@/stores/app';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  expireSsoJwkKey,
  getSsoJwkOverview,
  rotateSsoJwkKey,
  type SsoJwkKeyItemVO,
  type SsoJwkOverviewVO,
} from '../api/sso-server';
import {
  SSO_DISCOVERY_ENDPOINT_META,
  SSO_SERVER_PERMS,
  buildJwksDocument,
  copyPlainText,
  resolveJwkStatusMeta,
} from '../ssoServerHelper';

/**
 * 平台托管 RSA-2048 签名密钥与 Discovery 端点总览页签（Tab 3）：
 * 仅对平台默认租户视角持有 `61007`（`ext:sso-server:rotate-key`）的管理员开放，
 * 支持主密钥轮换、宽限态旧密钥提前退役，以及消费 `[U33]` `<AtengCodeView>` 展示只读 JWKS JSON。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoKeyTab' });

const props = withDefaults(
  defineProps<{
    /** 是否处于窄屏堆叠布局（堆叠态交由外层页面主容器整页滚动，桌面态由当前页签内滚动）。 */
    stacked?: boolean;
  }>(),
  {
    stacked: false,
  },
);

const appStore = useAppStore();
const loading = ref<boolean>(false);
const errorMessage = ref<string>('');
const overview = ref<SsoJwkOverviewVO | null>(null);

const endpointItems = computed(() => {
  const endpoints = overview.value?.endpoints ?? {};
  return SSO_DISCOVERY_ENDPOINT_META.map(meta => ({
    ...meta,
    url: endpoints[meta.key] || '',
  })).filter(item => Boolean(item.url));
});

const jwksDocument = computed(() => buildJwksDocument(overview.value?.publicJwks ?? []));

function asKeyRow(row: unknown): SsoJwkKeyItemVO {
  return row as SsoJwkKeyItemVO;
}

async function loadOverview(): Promise<void> {
  loading.value = true;
  errorMessage.value = '';
  try {
    overview.value = await getSsoJwkOverview();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveContextualErrorMessage(
        error,
        '获取签名密钥与端点总览失败，请稍后重试',
      );
    }
  } finally {
    loading.value = false;
  }
}

async function handleRotateKey(): Promise<void> {
  await runConfirmedAction({
    title: '轮换 RSA 主签名密钥确认',
    message:
      '确认立即生成新的 RSA-2048 主签名密钥吗？当前主密钥将转入宽限验签态（RETIRED_VERIFY_ONLY），并立即广播集群刷新 JWKS 缓存。',
    confirmButtonText: '确认轮换主密钥',
    successMessage: '已签发并激活新的 RSA-2048 主签名密钥',
    errorFallback: '轮换主签名密钥失败，请稍后重试',
    execute: async () => {
      await rotateSsoJwkKey();
    },
    onSuccess: async () => {
      await loadOverview();
    },
  });
}

async function handleExpireKey(row: SsoJwkKeyItemVO): Promise<void> {
  await runConfirmedAction({
    title: '提前退役旧签名密钥确认',
    message: `确认立即将宽限密钥 ${row.kid} 置为过期退役态吗？退役后该密钥公钥将立即从 /.well-known/jwks.json 移出，使用该旧密钥签发的 ID Token 将无法继续通过验签。`,
    confirmButtonText: '确认提前退役',
    successMessage: `已提前退役旧签名密钥 ${row.kid}`,
    errorFallback: '提前退役密钥失败，请稍后重试',
    execute: async () => {
      await expireSsoJwkKey(row.id);
    },
    onSuccess: async () => {
      await loadOverview();
    },
  });
}

onMounted(() => {
  void loadOverview();
});
</script>

<template>
  <div
    data-testid="sso-key-tab"
    class="sso-key-tab"
    :class="{ 'sso-key-tab--scrollable': !props.stacked }"
  >
    <div class="flex flex-col gap-3 pb-2">
    <!-- 顶部操作栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-3"
    >
      <div class="flex flex-col gap-0.5">
        <span class="text-sm font-semibold text-ink">平台托管 RSA-2048 签名密钥</span>
        <span class="text-xs text-ink-secondary">
          私钥仅在存储服务内部加密托管用于 RS256 签名，管理端与授权端仅读取公开 JWKS 元数据
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button
          v-permission="SSO_SERVER_PERMS.ROTATE_KEY"
          data-testid="sso-key-rotate-btn"
          type="primary"
          :icon="Key"
          :loading="loading"
          @click="handleRotateKey"
        >
          轮换签名密钥
        </el-button>
        <el-button data-testid="sso-key-refresh-btn" :icon="Refresh" :loading="loading" @click="loadOverview">
          刷新
        </el-button>
      </div>
    </div>

    <div
      v-if="errorMessage"
      data-testid="sso-key-load-error"
      role="alert"
      class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-[13px] text-[var(--solid-danger)]"
    >
      <span class="flex items-center gap-2">
        <el-icon :size="15"><Warning /></el-icon>
        <span>{{ errorMessage }}</span>
      </span>
      <el-button size="small" type="danger" plain @click="loadOverview">重试</el-button>
    </div>

    <div
      v-if="loading && !overview"
      class="rounded-[var(--solid-radius-lg)] border border-border bg-surface p-4"
    >
      <el-skeleton :rows="6" animated />
    </div>

    <template v-else-if="overview">
      <!-- 密钥生命周期表格 -->
      <div class="rounded-[var(--solid-radius-lg)] border border-border bg-surface p-4">
        <el-table :data="overview.keys" data-testid="sso-key-table" row-key="id" border>
          <el-table-column prop="kid" label="密钥指纹 (kid)" min-width="240">
            <template #default="{ row }">
              <div class="flex items-center gap-1.5">
                <code class="font-mono-data truncate text-xs text-ink">{{ asKeyRow(row).kid }}</code>
                <el-button
                  type="primary"
                  link
                  size="small"
                  aria-label="复制密钥 kid"
                  :icon="CopyDocument"
                  @click="copyPlainText(asKeyRow(row).kid, '已复制密钥 kid')"
                />
              </div>
            </template>
          </el-table-column>

          <el-table-column prop="alg" label="算法与位数" width="136" align="center">
            <template #default="{ row }">
              <span class="font-mono-data text-xs text-ink">
                {{ asKeyRow(row).alg }} · {{ asKeyRow(row).keySize }} bit
              </span>
            </template>
          </el-table-column>

          <el-table-column prop="status" label="状态" width="160" align="center">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="resolveJwkStatusMeta(asKeyRow(row).status).tagType"
                :effect="resolveJwkStatusMeta(asKeyRow(row).status).effect"
              >
                {{ resolveJwkStatusMeta(asKeyRow(row).status).label }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column prop="activatedTime" label="激活时间" width="168">
            <template #default="{ row }">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ asKeyRow(row).activatedTime || '--' }}
              </span>
            </template>
          </el-table-column>

          <el-table-column prop="expireTime" label="宽限到期时间" width="168">
            <template #default="{ row }">
              <span class="tabular-nums text-xs text-ink-secondary">
                {{ asKeyRow(row).expireTime || '--' }}
              </span>
            </template>
          </el-table-column>

          <el-table-column label="操作" width="112" fixed="right" align="center">
            <template #default="{ row }">
              <el-button
                v-if="asKeyRow(row).status === 'RETIRED_VERIFY_ONLY'"
                v-permission="SSO_SERVER_PERMS.ROTATE_KEY"
                :data-testid="`sso-key-expire-btn-${asKeyRow(row).id}`"
                type="danger"
                link
                size="small"
                @click="handleExpireKey(asKeyRow(row))"
              >
                提前退役
              </el-button>
              <span v-else class="text-xs text-ink-muted">--</span>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <!-- Discovery 端点清单与接入规范摘要 -->
      <div class="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section class="flex min-w-0 flex-col gap-2.5 rounded-[var(--solid-radius-lg)] border border-border bg-surface p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="m-0 text-sm font-semibold text-ink">OIDC Discovery 标准端点</h2>
            <code v-if="overview.issuer" class="font-mono-data min-w-0 break-all text-xs text-ink-secondary">
              {{ overview.issuer }}
            </code>
          </div>

          <el-alert
            type="info"
            :closable="false"
            show-icon
            title="接入要点：推荐使用 Authorization Code + PKCE (S256)；RS256 验签；RP 单点登出需携带已验签 id_token_hint 调用 /oauth2/logout。"
          />

          <div class="flex flex-col gap-1.5">
            <div
              v-for="item in endpointItems"
              :key="item.key"
              class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-sm)] border border-border bg-surface-subtle px-3 py-2 text-xs"
            >
              <div class="flex min-w-0 flex-1 items-center gap-2">
                <el-tag size="small" type="info" effect="plain" class="shrink-0 font-mono-data">
                  {{ item.method }}
                </el-tag>
                <span class="shrink-0 font-medium text-ink">{{ item.label }}</span>
                <code class="font-mono-data min-w-0 flex-1 truncate text-ink-secondary">
                  {{ item.url }}
                </code>
              </div>
              <el-button
                type="primary"
                link
                size="small"
                :aria-label="`复制 ${item.label}`"
                :icon="CopyDocument"
                @click="copyPlainText(item.url, `已复制 ${item.label}`)"
              >
                复制
              </el-button>
            </div>
          </div>
        </section>

        <section
          data-testid="sso-key-jwks-preview"
          class="flex min-w-0 flex-col gap-2 rounded-[var(--solid-radius-lg)] border border-border bg-surface p-4"
        >
          <AtengCodeView
            :code="jwksDocument"
            language="json"
            :theme="appStore.activeTheme"
            title="公开 JWKS 公钥集 (/.well-known/jwks.json)"
            max-height="360px"
            :copyable="true"
          />
        </section>
      </div>
    </template>
    </div>
  </div>
</template>

<style scoped>
.sso-key-tab--scrollable {
  block-size: 100%;
  min-block-size: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-inline-end: 4px;
}
</style>
