<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElAvatar, ElButton, ElIcon } from 'element-plus';
import { CircleCheck, Loading, Warning } from '@element-plus/icons-vue';
import BrandLogo from '@/components/BrandLogo.vue';
import ThemeToggle from '@/components/ThemeToggle.vue';
import { BRAND_CONFIG } from '@/config/brand';
import { resolveAuthenticatedRedirectTarget, sanitizeRedirectTarget } from '@/router/guards';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { awaitAllSettledRequests, resolveContextualErrorMessage } from '@/utils/http';
import {
  resolveSocialProviderLabel,
  sanitizeExternalAvatarUrl,
  submitSocialCallback,
  type SocialCallbackVO,
  type SocialPreviewVO,
} from '../api';
import { clearPendingSocialBind, savePendingSocialBind } from '../storage';

/**
 * 第三方社交授权统一公开回调页（`/auth/social/callback`）：
 * 免认证放行（含携带过期残余本地令牌），完成 `CANCELLED`、`BOUND`、`BIND_REQUIRED` 与
 * `LOGIN_READY`（含管理端用户信息与动态权限路由并发水合及失败回滚）四态流转。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'ExtAuthSocialCallbackView' });

type CallbackPhase = 'loading' | 'cancelled' | 'bound' | 'error';

const DEFAULT_BIND_EXPIRE_SECONDS = 600;

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const permissionStore = usePermissionStore();

const phase = ref<CallbackPhase>('loading');
const statusMessage = ref<string>('正在完成社交账号验证...');
const errorMessage = ref<string>('');
const backTarget = ref<string>('/login');
const backButtonText = ref<string>('返回登录页');
const preview = ref<SocialPreviewVO | null>(null);

const safeAvatarUrl = computed<string | undefined>(() =>
  sanitizeExternalAvatarUrl(preview.value?.avatar),
);

const previewTitle = computed<string>(() => {
  if (!preview.value) {
    return '';
  }
  const channel = resolveSocialProviderLabel(preview.value.providerType, preview.value.providerKey);
  const name = preview.value.nickname?.trim() || preview.value.username?.trim();
  return name ? `${channel} · ${name}` : channel;
});

function resolveSingleQueryString(rawValue: unknown): string | undefined {
  const candidate = Array.isArray(rawValue) ? rawValue[0] : rawValue;
  if (typeof candidate !== 'string') {
    return undefined;
  }
  const trimmed = candidate.trim();
  return trimmed || undefined;
}

async function handleLoginReadyFlow(result: SocialCallbackVO): Promise<void> {
  const loginTicket = result.loginTicket?.trim();
  if (!loginTicket) {
    throw new Error('服务端未返回有效的社交直登凭证，请重新授权');
  }

  preview.value = result.socialPreview ?? null;
  statusMessage.value = '验证通过，正在加载工作台与权限路由...';

  let loginSucceeded = false;
  try {
    await authStore.login({
      tenantCode: result.tenantCode?.trim() || undefined,
      grantType: 'social',
      extras: {
        ticket: loginTicket,
      },
    });
    loginSucceeded = true;
    clearPendingSocialBind();

    await awaitAllSettledRequests([authStore.fetchUserInfo(), permissionStore.buildRoutes(router)]);
    permissionStore.syncExtensionProtectedRoutes(router, authStore.enabledExtensions);

    const targetPath = resolveAuthenticatedRedirectTarget(result.postLoginRedirect, permissionStore);
    await router.replace(targetPath);
  } catch (error) {
    if (loginSucceeded && authStore.isAuthenticated) {
      authStore.clearLocalSession(router);
    }
    throw error;
  }
}

async function handleBindRequiredFlow(
  result: SocialCallbackVO,
  fallbackProviderKey?: string,
): Promise<void> {
  const bindTicket = result.bindTicket?.trim();
  if (!bindTicket) {
    throw new Error('服务端未返回有效的待绑定凭证，请重新授权');
  }

  // 若浏览器本地残留旧令牌，切回 /login 前先清本地会话，防止守卫触发失效 /info 请求陷入重登打断
  if (authStore.isAuthenticated) {
    authStore.clearLocalSession(router);
  }

  const safePostLogin = sanitizeRedirectTarget(result.postLoginRedirect);
  const expireSeconds =
    typeof result.expireSeconds === 'number' &&
    Number.isFinite(result.expireSeconds) &&
    result.expireSeconds > 0
      ? Math.trunc(result.expireSeconds)
      : DEFAULT_BIND_EXPIRE_SECONDS;
  const resolvedProviderKey =
    result.socialPreview?.providerKey?.trim() || fallbackProviderKey || 'social';
  const resolvedProviderType = result.socialPreview?.providerType?.trim() || 'OIDC';

  savePendingSocialBind({
    bindTicket,
    expiresAt: Date.now() + expireSeconds * 1_000,
    tenantCode: result.tenantCode?.trim() || undefined,
    providerKey: resolvedProviderKey,
    providerType: resolvedProviderType,
    socialPreview: result.socialPreview ?? undefined,
    postLoginRedirect: safePostLogin,
  });

  await router.replace({
    path: '/login',
    query: safePostLogin ? { redirect: safePostLogin } : undefined,
  });
}

async function runCallbackFlow(): Promise<void> {
  const state = resolveSingleQueryString(route.query.state);
  const code = resolveSingleQueryString(route.query.code);
  const authCode = resolveSingleQueryString(route.query.authCode);
  const errorParam = resolveSingleQueryString(route.query.error);
  const errorDescription =
    resolveSingleQueryString(route.query.error_description) ??
    resolveSingleQueryString(route.query.errorDescription);
  const providerKey = resolveSingleQueryString(route.query.providerKey);

  if (!state) {
    phase.value = 'error';
    statusMessage.value = '授权验证失败';
    errorMessage.value = '回调地址缺少必需的授权状态参数，请返回重新发起登录';
    return;
  }

  try {
    const result = await submitSocialCallback({
      state,
      code,
      authCode,
      error: errorParam,
      errorDescription,
      providerKey,
    });

    const isBindMode = result.mode === 'bind';
    backTarget.value = isBindMode ? '/profile?tab=social' : '/login';
    backButtonText.value = isBindMode ? '返回个人中心' : '返回登录页';
    preview.value = result.socialPreview ?? null;

    if (result.status === 'CANCELLED') {
      phase.value = 'cancelled';
      statusMessage.value =
        result.message?.trim() ||
        (isBindMode ? '您已取消本次社交账号绑定授权' : '您已取消本次社交账号登录授权');
      return;
    }

    if (result.status === 'BOUND') {
      phase.value = 'bound';
      statusMessage.value = '社交账号绑定成功，正在返回个人中心...';
      await router.replace('/profile?tab=social');
      return;
    }

    if (result.status === 'BIND_REQUIRED') {
      statusMessage.value = '首次使用该社交账号登录，正在前往账号绑定验证...';
      await handleBindRequiredFlow(result, providerKey);
      return;
    }

    if (result.status === 'LOGIN_READY') {
      await handleLoginReadyFlow(result);
      return;
    }

    throw new Error(result.message?.trim() || '未识别的社交授权回调状态');
  } catch (error) {
    phase.value = 'error';
    statusMessage.value = '社交账号认证未完成';
    errorMessage.value = resolveContextualErrorMessage(
      error,
      '社交账号授权校验失败，请返回后重新尝试',
    );
  }
}

function handleBack(): void {
  void router.replace(backTarget.value);
}

onMounted(() => {
  void runCallbackFlow();
});
</script>

<template>
  <main
    class="solid-social-callback-stage box-border flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas px-4 py-8"
  >
    <div class="flex w-full max-w-[440px] items-center justify-between">
      <BrandLogo :size="24" wordmark-size="lg" />
      <ThemeToggle />
    </div>

    <section
      class="w-full max-w-[440px] rounded-[var(--solid-radius-lg)] border border-border bg-surface p-6 text-center shadow-[var(--solid-shadow-floating)]"
    >
      <div class="mb-4 flex justify-center">
        <span
          v-if="phase === 'loading'"
          class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--solid-primary-soft)] text-[var(--solid-primary)]"
        >
          <el-icon :size="22" class="is-loading"><Loading /></el-icon>
        </span>
        <span
          v-else-if="phase === 'bound'"
          class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--solid-success-soft)] text-[var(--solid-success)]"
        >
          <el-icon :size="22"><CircleCheck /></el-icon>
        </span>
        <span
          v-else-if="phase === 'cancelled'"
          class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--solid-warning-soft)] text-[var(--solid-warning)]"
        >
          <el-icon :size="22"><Warning /></el-icon>
        </span>
        <span
          v-else
          class="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--solid-danger-soft)] text-[var(--solid-danger)]"
        >
          <el-icon :size="22"><Warning /></el-icon>
        </span>
      </div>

      <h1 data-testid="social-callback-status" class="m-0 text-base font-semibold text-ink">
        {{ statusMessage }}
      </h1>

      <div
        v-if="previewTitle"
        class="mt-3 inline-flex items-center gap-2 rounded-[var(--solid-radius-pill)] border border-border bg-[var(--solid-bg-subtle)] px-3 py-1 text-xs text-ink-regular"
      >
        <el-avatar v-if="safeAvatarUrl" :size="18" :src="safeAvatarUrl" :alt="previewTitle" />
        <span>{{ previewTitle }}</span>
      </div>

      <div
        v-if="phase === 'error' && errorMessage"
        data-testid="social-callback-error"
        role="alert"
        class="mt-4 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2.5 text-left text-[13px] leading-relaxed text-[var(--solid-danger)]"
      >
        {{ errorMessage }}
      </div>

      <div v-if="phase === 'cancelled' || phase === 'error'" class="mt-5 flex justify-center">
        <el-button data-testid="social-callback-back-btn" type="primary" @click="handleBack">
          {{ backButtonText }}
        </el-button>
      </div>
    </section>

    <footer class="text-xs text-ink-muted">
      <span class="font-mono-data">{{ BRAND_CONFIG.version }}</span>
      <span class="mx-1.5" aria-hidden="true">·</span>
      <span>{{ BRAND_CONFIG.footerBrandText }}</span>
    </footer>
  </main>
</template>

<style scoped>
.solid-social-callback-stage {
  background-image:
    linear-gradient(to right, var(--solid-border-light) 1px, transparent 1px),
    linear-gradient(to bottom, var(--solid-border-light) 1px, transparent 1px);
  background-size: 48px 48px;
}
</style>
