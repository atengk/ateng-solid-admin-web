<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElAlert, ElButton, ElIcon, ElSkeleton, ElTag } from 'element-plus';
import { CopyDocument, RefreshRight, Warning } from '@element-plus/icons-vue';
import { AtengCodeView, AtengDialog } from '@atengk/element-plus';
import { useAppStore } from '@/stores/app';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import { getSsoJwkOverview, type SsoClientVO, type SsoJwkOverviewVO } from '../api/sso-server';
import {
  SSO_DISCOVERY_ENDPOINT_META,
  buildClientIntegrationSnippet,
  buildJwksDocument,
  copyPlainText,
} from '../ssoServerHelper';

/**
 * 客户端 OIDC 接入摘要与只读 Discovery / JWKS 展示弹窗（720px）：
 * 消费 `[U33]` `<AtengCodeView>` 渲染只读配置 JSON 与公开 JWKS，严禁内嵌任何交互式 PKCE 调试器。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoClientIntegrationDialog' });

const props = defineProps<{
  /** 弹窗显隐状态（v-model）。 */
  modelValue: boolean;
  /** 可选目标客户端视图（传入时展示该客户端的接入参数 JSON）。 */
  client?: SsoClientVO | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
}>();

const visible = computed<boolean>({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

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

const clientSnippet = computed<Record<string, unknown> | null>(() => {
  if (!props.client) {
    return null;
  }
  return buildClientIntegrationSnippet(props.client, overview.value);
});

const jwksDocument = computed(() => buildJwksDocument(overview.value?.publicJwks ?? []));

async function loadOverview(): Promise<void> {
  loading.value = true;
  errorMessage.value = '';
  try {
    overview.value = await getSsoJwkOverview();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveContextualErrorMessage(
        error,
        '获取 Discovery 与 JWKS 公钥摘要失败，请稍后重试',
      );
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.modelValue,
  opened => {
    if (opened) {
      void loadOverview();
    }
  },
);
</script>

<template>
  <AtengDialog
    v-model="visible"
    :title="client ? `OIDC 接入参数 · ${client.clientName}` : 'OIDC Discovery 与公开 JWKS'"
    width="720px"
    :show-confirm="false"
    cancel-text="关闭"
  >
    <div data-testid="sso-integration-dialog" class="flex flex-col gap-4">
      <div
        v-if="errorMessage"
        role="alert"
        class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
      >
        <span class="flex items-center gap-2">
          <el-icon :size="14"><Warning /></el-icon>
          <span>{{ errorMessage }}</span>
        </span>
        <el-button size="small" type="danger" plain :icon="RefreshRight" @click="loadOverview">
          重试
        </el-button>
      </div>

      <el-skeleton v-if="loading && !overview" :rows="6" animated />

      <template v-else-if="overview">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="标准 OIDC 1.0 Core 接入说明：ID Token 固定采用 RS256 签名；请优先通过 Discovery 地址自动发现端点，并定期拉取 JWKS 缓存公钥验签。"
        />

        <!-- 标准端点只读列表 -->
        <section class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <span class="text-[13px] font-medium text-ink">标准 OAuth 2.0 / OIDC 端点</span>
            <span v-if="overview.issuer" class="font-mono-data text-xs text-ink-secondary">
              Issuer: {{ overview.issuer }}
            </span>
          </div>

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

        <!-- 当前客户端接入配置 JSON 片段 -->
        <section v-if="clientSnippet" data-testid="sso-integration-client-code" class="flex flex-col gap-2">
          <AtengCodeView
            :code="clientSnippet"
            language="json"
            :theme="appStore.activeTheme"
            title="客户端接入参考配置（不含密钥明文）"
            max-height="260px"
            :copyable="true"
          />
        </section>

        <!-- 公开 JWKS JSON -->
        <section data-testid="sso-integration-jwks-code" class="flex flex-col gap-2">
          <AtengCodeView
            :code="jwksDocument"
            language="json"
            :theme="appStore.activeTheme"
            title="公开 JWKS 验签密钥集 (/.well-known/jwks.json)"
            max-height="240px"
            :copyable="true"
          />
        </section>
      </template>
    </div>
  </AtengDialog>
</template>

<style scoped></style>
