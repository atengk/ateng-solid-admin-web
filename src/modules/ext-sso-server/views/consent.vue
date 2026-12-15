<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElButton, ElCheckbox, ElCheckboxGroup, ElIcon, ElSkeleton, ElTag } from 'element-plus';
import { Lock, RefreshRight, SwitchButton, Warning } from '@element-plus/icons-vue';
import BrandLogo from '@/components/BrandLogo.vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  confirmSsoAuthorize,
  inspectSsoAuthorize,
  type SsoAuthorizeInspectVO,
} from '../api/sso-server';
import {
  browserNavigation,
  resolveSafeExternalRedirectUrl,
  resolveScopeMeta,
  validateLogoUrl,
} from '../ssoServerHelper';

/**
 * 企业统一身份源（OAuth 2.0 / OIDC）全屏独立授权确认页（`/sso/consent`）：
 * 承载 `auth_req_id` 两阶段授权桥接（`req1 -> req2` `router.replace` 刷新幂等、`REAUTH_REQUIRED` 无痕重登、
 * `REDIRECT` 安全外跳以及最小权限 Scope 勾选同意/拒绝回跳），面向零菜单员工完整放行。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ExtSsoServerConsent' });

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const loading = ref<boolean>(true);
const confirming = ref<boolean>(false);
const errorMessage = ref<string>('');
const inspectData = ref<SsoAuthorizeInspectVO | null>(null);
const currentAuthReqId = ref<string>('');
const selectedScopes = ref<string[]>([]);
const logoLoadFailed = ref<boolean>(false);

const routeAuthReqId = computed<string>(() => {
  const raw = route.query.auth_req_id;
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return typeof candidate === 'string' ? candidate.trim() : '';
});

const safeLogoUrl = computed<string | undefined>(() => {
  if (logoLoadFailed.value) {
    return undefined;
  }
  const raw = inspectData.value?.logoUrl?.trim();
  if (!raw || validateLogoUrl(raw) !== undefined) {
    return undefined;
  }
  return raw;
});

const clientMonogram = computed<string>(() => {
  const name = inspectData.value?.clientName?.trim() || inspectData.value?.clientId?.trim() || '应用';
  return name.slice(0, 1).toUpperCase();
});

const scopeItems = computed(() =>
  (inspectData.value?.requestedScopes ?? []).map(scope => resolveScopeMeta(scope)),
);

const canApprove = computed<boolean>(() => {
  if (!inspectData.value || confirming.value || loading.value) {
    return false;
  }
  const requested = inspectData.value.requestedScopes;
  if (requested.length === 0) {
    return true;
  }
  if (requested.includes('openid') && !selectedScopes.value.includes('openid')) {
    return false;
  }
  return selectedScopes.value.length > 0;
});

function buildConsentReturnPath(authReqId: string): string {
  const trimmed = authReqId.trim();
  return trimmed
    ? `/sso/consent?auth_req_id=${encodeURIComponent(trimmed)}`
    : '/sso/consent';
}

async function redirectToLoginForReauth(targetAuthReqId: string): Promise<void> {
  // 重登挑战严禁消费 req1 或调用远程登出，仅清理本地 SPA 会话并保留 auth_req_id 回跳
  authStore.clearLocalSession(router);
  await router.replace({
    path: '/login',
    query: { redirect: buildConsentReturnPath(targetAuthReqId) },
  });
}

function redirectToClientCallback(rawRedirectTo?: string | null): void {
  const safeUrl = resolveSafeExternalRedirectUrl(rawRedirectTo);
  if (!safeUrl) {
    errorMessage.value = '服务端返回的授权回调地址格式非法，已中止跳转';
    return;
  }
  browserNavigation.assign(safeUrl);
}

async function loadAuthorizationRequest(): Promise<void> {
  const reqId = routeAuthReqId.value;
  errorMessage.value = '';
  logoLoadFailed.value = false;

  if (!reqId) {
    loading.value = false;
    inspectData.value = null;
    errorMessage.value = '缺少授权请求标识（auth_req_id），请从接入应用重新发起单点登录。';
    return;
  }

  loading.value = true;
  try {
    const result = await inspectSsoAuthorize({ authReqId: reqId });
    if (result.status === 'REDIRECT') {
      redirectToClientCallback(result.redirectTo);
      return;
    }
    if (result.status === 'REAUTH_REQUIRED') {
      await redirectToLoginForReauth(result.authReqId?.trim() || reqId);
      return;
    }

    const nextReqId = result.authReqId?.trim() || reqId;
    currentAuthReqId.value = nextReqId;
    inspectData.value = result;
    selectedScopes.value = [...result.requestedScopes];

    // 将 req1 替换为已绑定登录主体的 req2，保证刷新页面幂等恢复当前确认界面
    if (nextReqId !== reqId) {
      await router.replace({
        path: route.path,
        query: { ...route.query, auth_req_id: nextReqId },
      });
    }
  } catch (error) {
    inspectData.value = null;
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveContextualErrorMessage(
        error,
        '授权请求校验失败或已过期，请返回接入应用重新发起登录',
      );
    }
  } finally {
    loading.value = false;
  }
}

async function handleDecision(approved: boolean): Promise<void> {
  if (confirming.value || !inspectData.value) {
    return;
  }
  const activeReqId = currentAuthReqId.value || routeAuthReqId.value;
  if (!activeReqId) {
    errorMessage.value = '授权请求标识失效，请重新发起授权流程';
    return;
  }

  confirming.value = true;
  errorMessage.value = '';
  try {
    const requested = inspectData.value.requestedScopes;
    const effectiveApprovedScopes = approved
      ? Array.from(
          new Set([
            ...(requested.includes('openid') ? ['openid'] : []),
            ...selectedScopes.value.filter(scope => requested.includes(scope)),
          ]),
        )
      : undefined;

    const confirmed = await confirmSsoAuthorize({
      authReqId: activeReqId,
      approved,
      ...(effectiveApprovedScopes ? { approvedScopes: effectiveApprovedScopes } : {}),
    });
    redirectToClientCallback(confirmed.redirectTo);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      errorMessage.value = resolveContextualErrorMessage(
        error,
        approved ? '提交授权确认失败，请稍后重试' : '提交拒绝决策失败，请稍后重试',
      );
    }
  } finally {
    confirming.value = false;
  }
}

async function handleSwitchAccount(): Promise<void> {
  const targetReqId = currentAuthReqId.value || routeAuthReqId.value;
  await redirectToLoginForReauth(targetReqId);
}

async function handleGoProfile(): Promise<void> {
  await router.replace('/profile');
}

watch(
  () => routeAuthReqId.value,
  (nextId, prevId) => {
    if (nextId && nextId !== prevId && nextId !== currentAuthReqId.value) {
      void loadAuthorizationRequest();
    }
  },
);

onMounted(() => {
  void loadAuthorizationRequest();
});
</script>

<template>
  <main
    data-testid="sso-consent-page"
    class="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8 text-ink"
  >
    <div
      class="w-full max-w-[460px] rounded-[var(--solid-radius-lg)] border border-border bg-surface p-6 shadow-[var(--solid-shadow-floating)]"
    >
      <!-- 顶部品牌与身份源标识 -->
      <header class="mb-5 flex items-center justify-between border-b border-border-subtle pb-4">
        <BrandLogo :size="24" wordmark-size="md" />
        <span
          class="inline-flex items-center gap-1 rounded-[var(--solid-radius-pill)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] px-2.5 py-0.5 text-xs font-medium text-primary"
        >
          <el-icon :size="12"><Lock /></el-icon>
          <span>企业统一身份源</span>
        </span>
      </header>

      <!-- 加载态骨架 -->
      <div v-if="loading" data-testid="sso-consent-loading" class="py-4">
        <el-skeleton :rows="6" animated />
      </div>

      <!-- 错误提示态 -->
      <div v-else-if="errorMessage && !inspectData" data-testid="sso-consent-error" class="space-y-4">
        <div
          role="alert"
          class="flex items-start gap-2.5 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] p-3.5 text-[13px] leading-relaxed text-[var(--solid-danger)]"
        >
          <el-icon :size="16" class="mt-0.5 shrink-0"><Warning /></el-icon>
          <span>{{ errorMessage }}</span>
        </div>

        <div class="flex flex-wrap items-center justify-end gap-2">
          <el-button
            v-if="routeAuthReqId"
            data-testid="sso-consent-retry-btn"
            :icon="RefreshRight"
            @click="loadAuthorizationRequest"
          >
            重新检测
          </el-button>
          <el-button data-testid="sso-consent-profile-btn" @click="handleGoProfile">
            个人中心
          </el-button>
          <el-button
            type="primary"
            plain
            data-testid="sso-consent-switch-account-btn"
            :icon="SwitchButton"
            @click="handleSwitchAccount"
          >
            切换账号
          </el-button>
        </div>
      </div>

      <!-- 授权确认卡片主内容 -->
      <div v-else-if="inspectData" class="flex flex-col gap-4">
        <div class="flex items-start gap-3">
          <img
            v-if="safeLogoUrl"
            :src="safeLogoUrl"
            :alt="`${inspectData.clientName || inspectData.clientId} 应用图标`"
            class="h-11 w-11 shrink-0 rounded-[var(--solid-radius-md)] border border-border object-contain p-1"
            @error="logoLoadFailed = true"
          />
          <div
            v-else
            aria-hidden="true"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] text-base font-bold text-primary"
          >
            {{ clientMonogram }}
          </div>

          <div class="min-w-0 flex-1">
            <h1 class="m-0 text-base leading-snug font-semibold text-ink">
              授权「{{ inspectData.clientName || inspectData.clientId }}」登录您的账号
            </h1>
            <div class="mt-1 font-mono-data text-xs text-ink-secondary">
              {{ inspectData.clientId }}
            </div>
            <p
              v-if="inspectData.description"
              class="mt-1.5 mb-0 text-xs leading-relaxed text-ink-secondary"
            >
              {{ inspectData.description }}
            </p>
          </div>
        </div>

        <!-- 当前登录主体摘要 -->
        <div
          data-testid="sso-consent-account-box"
          class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-3 py-2.5 text-xs"
        >
          <div class="min-w-0 flex-1">
            <div class="text-ink-secondary">当前已登录身份</div>
            <div class="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-ink">
              <span class="font-mono-data">{{ inspectData.username || authStore.user?.username || '--' }}</span>
              <el-tag
                v-if="inspectData.tenantCode"
                size="small"
                type="info"
                effect="plain"
                class="font-mono-data"
              >
                租户 {{ inspectData.tenantCode }}
              </el-tag>
            </div>
          </div>
          <el-button
            type="primary"
            link
            size="small"
            data-testid="sso-consent-switch-account-btn"
            @click="handleSwitchAccount"
          >
            切换账号
          </el-button>
        </div>

        <!-- 权限勾选清单 -->
        <section aria-labelledby="consent-scopes-heading" class="flex flex-col gap-2">
          <div class="flex items-center justify-between">
            <h2 id="consent-scopes-heading" class="m-0 text-[13px] font-medium text-ink">
              该应用申请访问以下账号信息
            </h2>
            <span class="text-xs text-ink-muted">请确认授权范围</span>
          </div>

          <el-checkbox-group
            v-model="selectedScopes"
            data-testid="sso-consent-scope-group"
            class="flex flex-col gap-2"
          >
            <div
              v-for="item in scopeItems"
              :key="item.scope"
              class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-border bg-surface px-3 py-2.5"
            >
              <el-checkbox
                :value="item.scope"
                :disabled="item.scope === 'openid' || confirming"
                :data-testid="`sso-consent-scope-${item.scope}`"
              >
                <div class="flex flex-col gap-0.5 whitespace-normal">
                  <div class="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                    <span>{{ item.label }}</span>
                    <el-tag v-if="item.scope === 'openid'" size="small" type="info" effect="light">
                      必选
                    </el-tag>
                  </div>
                  <span class="text-xs leading-normal text-ink-secondary">
                    {{ item.description }}
                  </span>
                </div>
              </el-checkbox>
            </div>
          </el-checkbox-group>

          <p
            v-if="inspectData.rememberableScopes.length > 0"
            class="m-0 text-xs leading-relaxed text-ink-muted"
          >
            批准后将为您记住本次授权范围，后续登录免重复确认；您可随时在个人中心撤销授权。
          </p>
        </section>

        <div
          v-if="errorMessage"
          data-testid="sso-consent-submit-error"
          role="alert"
          class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
        >
          <el-icon :size="14" class="mt-0.5 shrink-0"><Warning /></el-icon>
          <span>{{ errorMessage }}</span>
        </div>

        <div class="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
          <el-button
            data-testid="sso-consent-deny-btn"
            :disabled="confirming"
            @click="handleDecision(false)"
          >
            拒绝授权
          </el-button>
          <el-button
            data-testid="sso-consent-approve-btn"
            type="primary"
            :loading="confirming"
            :disabled="!canApprove"
            @click="handleDecision(true)"
          >
            同意并授权登录
          </el-button>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped></style>
