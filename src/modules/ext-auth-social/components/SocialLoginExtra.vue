<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElButton, ElTooltip } from 'element-plus';
import type { SolidLoginOverlay, SolidSlotContext } from '@/extensions/types';
import { sanitizeRedirectTarget } from '@/router/guards';
import {
  SOCIAL_OVERLAY_CLEAR_ERROR_CODES,
  buildSocialCallbackRedirectUri,
  parsePublicSocialProviders,
  requestSocialAuthorize,
  resolveSocialProviderLabel,
  type SocialPublicProviderVO,
} from '../api';
import { redirectBrowserToAuthorizeUrl } from '../navigation';
import { clearPendingSocialBind, readPendingSocialBind } from '../storage';
import SocialProviderIcon from './SocialProviderIcon.vue';

/**
 * 登录页 `login-extra` 扩展插槽组件：
 * 根据 `login-config` 下发的零密钥渠道列表渲染第三方社交登录按钮，
 * 并在 `BIND_REQUIRED` 回流 /login 后从 `sessionStorage` 恢复待绑定状态激活宿主登录覆盖层。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'SocialLoginExtra' });

const props = defineProps<{
  /**
   * 登录前只读扩展能力上下文（含 auth-social 公开元数据）
   */
  context?: SolidSlotContext;
  /**
   * 是否开启 SaaS 多租户模式
   */
  tenantEnabled?: boolean;
  /**
   * 宿主公共租户编码当前值
   */
  tenantCode?: string;
  /**
   * 登录前置安全配置是否就绪
   */
  configReady?: boolean;
  /**
   * 宿主是否正在提交登录认证
   */
  submitting?: boolean;
  /**
   * 宿主是否处于锁定状态
   */
  isLocked?: boolean;
  /**
   * 宿主是否处于 IP 防爆破锁定状态
   */
  isIpLocked?: boolean;
  /**
   * 触发宿主公共租户编码校验
   */
  validateTenantCode?: () => Promise<boolean>;
  /**
   * 上报错误至宿主统一横幅
   */
  reportError?: (error: unknown, fallbackMessage?: string) => void;
  /**
   * 清理宿主错误横幅
   */
  clearError?: () => void;
  /**
   * 租户不可用或未就绪时触发宿主聚焦租户框
   */
  onTenantUnavailable?: () => void;
  /**
   * 激活宿主登录覆盖层
   */
  setLoginOverlay?: (overlay: SolidLoginOverlay | null) => void;
  /**
   * 静默清除宿主登录覆盖层
   */
  clearLoginOverlay?: () => void;
}>();

const route = useRoute();
const redirectingKey = ref<string | null>(null);

const providers = computed<SocialPublicProviderVO[]>(() =>
  parsePublicSocialProviders(props.context?.loginExtensionMetadata['auth-social']),
);

const isCompactIconMode = computed<boolean>(() => providers.value.length > 3);

const buttonsDisabled = computed<boolean>(() =>
  Boolean(
    props.submitting ||
      props.configReady === false ||
      props.isLocked ||
      props.isIpLocked,
  ),
);

function restorePendingBindOverlay(): void {
  const pending = readPendingSocialBind();
  if (!pending || !props.setLoginOverlay) {
    return;
  }

  const matchedProvider = providers.value.find(item => item.providerKey === pending.providerKey);
  const channelLabel =
    matchedProvider?.displayName ??
    resolveSocialProviderLabel(pending.providerType, pending.providerKey);
  const accountLabel =
    pending.socialPreview?.nickname?.trim() || pending.socialPreview?.username?.trim() || '';
  const title = accountLabel
    ? `绑定${channelLabel}账号：${accountLabel}`
    : `绑定${channelLabel}账号`;
  const description = pending.tenantCode
    ? `请使用租户 ${pending.tenantCode} 下的已启用后台账号登录以完成首次绑定`
    : '请使用已启用的后台账号登录以完成首次绑定';

  props.setLoginOverlay({
    title,
    description,
    lockedTenantCode: pending.tenantCode,
    extras: {
      socialBindTicket: pending.bindTicket,
    },
    clearOnErrorCodes: [...SOCIAL_OVERLAY_CLEAR_ERROR_CODES],
    onCancel: () => {
      clearPendingSocialBind();
    },
    onSuccess: () => {
      clearPendingSocialBind();
    },
  });
}

async function ensureTenantReady(): Promise<boolean> {
  if (!props.tenantEnabled) {
    return true;
  }
  if (props.validateTenantCode) {
    const valid = await props.validateTenantCode();
    if (!valid) {
      props.onTenantUnavailable?.();
    }
    return valid;
  }
  if (!(props.tenantCode ?? '').trim()) {
    props.onTenantUnavailable?.();
    return false;
  }
  return true;
}

async function handleSocialAuthorize(provider: SocialPublicProviderVO): Promise<void> {
  if (buttonsDisabled.value || redirectingKey.value !== null) {
    return;
  }

  props.clearError?.();
  const tenantReady = await ensureTenantReady();
  if (!tenantReady) {
    return;
  }

  redirectingKey.value = provider.providerKey;
  try {
    const result = await requestSocialAuthorize({
      providerKey: provider.providerKey,
      mode: 'login',
      tenantCode: props.tenantEnabled ? (props.tenantCode ?? '').trim() : undefined,
      redirectUri: buildSocialCallbackRedirectUri(),
      postLoginRedirect: sanitizeRedirectTarget(route.query.redirect),
    });
    redirectBrowserToAuthorizeUrl(result.authorizeUrl);
  } catch (error) {
    props.reportError?.(error, `发起${provider.displayName}登录授权失败，请稍后重试`);
  } finally {
    redirectingKey.value = null;
  }
}

onMounted(() => {
  restorePendingBindOverlay();
});

onBeforeUnmount(() => {
  props.clearLoginOverlay?.();
});
</script>

<template>
  <div v-if="providers.length > 0" data-testid="login-social-section" class="mt-2">
    <div class="mb-3 flex h-[18px] items-center gap-3 text-xs text-ink-muted">
      <span class="h-px flex-1 bg-border" aria-hidden="true" />
      <span>其他登录方式</span>
      <span class="h-px flex-1 bg-border" aria-hidden="true" />
    </div>

    <div class="solid-social-row flex h-9 items-center justify-center gap-2">
      <template v-if="isCompactIconMode">
        <el-tooltip
          v-for="provider in providers"
          :key="provider.providerKey"
          :content="`使用 ${provider.displayName} 登录`"
          placement="top"
        >
          <el-button
            :data-testid="`login-social-btn-${provider.providerKey}`"
            data-compact-mode="icon"
            plain
            :aria-label="`使用 ${provider.displayName} 登录`"
            :title="`使用 ${provider.displayName} 登录`"
            class="h-9 w-9 shrink-0 px-0"
            :loading="redirectingKey === provider.providerKey"
            :disabled="
              buttonsDisabled || (redirectingKey !== null && redirectingKey !== provider.providerKey)
            "
            @click="handleSocialAuthorize(provider)"
          >
            <SocialProviderIcon
              v-if="redirectingKey !== provider.providerKey"
              :icon="provider.icon"
              :provider-type="provider.providerType"
            />
          </el-button>
        </el-tooltip>
      </template>

      <template v-else>
        <el-button
          v-for="provider in providers"
          :key="provider.providerKey"
          :data-testid="`login-social-btn-${provider.providerKey}`"
          data-compact-mode="labeled"
          plain
          class="h-9 min-w-0 max-w-[148px] flex-1"
          :loading="redirectingKey === provider.providerKey"
          :disabled="
            buttonsDisabled || (redirectingKey !== null && redirectingKey !== provider.providerKey)
          "
          @click="handleSocialAuthorize(provider)"
        >
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <SocialProviderIcon :icon="provider.icon" :provider-type="provider.providerType" />
            <span class="truncate">{{ provider.displayName }}</span>
          </span>
        </el-button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.solid-social-row :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
