<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElAvatar, ElButton, ElIcon, ElTag } from 'element-plus';
import { Link, RefreshRight, Warning, WarningFilled } from '@element-plus/icons-vue';
import type { PersonalProfileVO } from '@/api/auth';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import type { SolidSlotContext } from '@/extensions/types';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  buildSocialCallbackRedirectUri,
  getSocialBindings,
  parsePublicSocialProviders,
  requestSocialAuthorize,
  resolveSocialProviderLabel,
  sanitizeExternalAvatarUrl,
  unbindSocialAccount,
  type SocialBindingVO,
  type SocialPublicProviderVO,
} from '../api';
import { redirectBrowserToAuthorizeUrl } from '../navigation';
import SocialProviderIcon from './SocialProviderIcon.vue';

/**
 * 个人中心 `profile-tab` 社交账号绑定页签组件：
 * 并发聚合本人归属租户绑定列表与登录前公开渠道清单，展示已启用渠道绑定状态、
 * 已停用历史渠道自解绑与超管跨租户观察态提示。
 *
 * @author Ateng
 * @since 2026-12-08
 */
defineOptions({ name: 'SocialProfileTab' });

const props = defineProps<{
  /**
   * 登录后扩展只读能力上下文
   */
  context?: SolidSlotContext;
  /**
   * 个人中心拉取的当前用户完整资料
   */
  profile?: PersonalProfileVO | null;
}>();

interface ActiveSocialChannelRow {
  provider: SocialPublicProviderVO;
  binding: SocialBindingVO | null;
}

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const loading = ref<boolean>(false);
const loadError = ref<string>('');
const configWarning = ref<string>('');
const actionError = ref<string>('');
const bindingKey = ref<string | null>(null);
const unbindingKey = ref<string | null>(null);
const bindings = ref<SocialBindingVO[]>([]);
const loadedMetadata = ref<Readonly<Record<string, unknown>> | null>(null);

const isCrossTenantObserving = computed<boolean>(() => {
  if (tenantStore.isObservingTenant) {
    return true;
  }
  const ownerTenantId = props.profile?.tenantId?.trim();
  if (authStore.tenantEnabled && ownerTenantId) {
    return tenantStore.activeTenantId !== ownerTenantId;
  }
  return false;
});

const effectiveMetadata = computed<Readonly<Record<string, unknown>> | null>(
  () => authStore.getLoginExtension('auth-social')?.metadata ?? loadedMetadata.value,
);

const enabledProviders = computed<SocialPublicProviderVO[]>(() =>
  parsePublicSocialProviders(effectiveMetadata.value),
);

const bindingLookup = computed<Map<string, SocialBindingVO>>(() => {
  const map = new Map<string, SocialBindingVO>();
  for (const item of bindings.value) {
    const normalizedKey = item.providerKey.trim().toLowerCase();
    if (normalizedKey) {
      map.set(normalizedKey, item);
    }
  }
  return map;
});

const activeChannels = computed<ActiveSocialChannelRow[]>(() =>
  enabledProviders.value.map(provider => ({
    provider,
    binding: bindingLookup.value.get(provider.providerKey) ?? null,
  })),
);

const disabledBindings = computed<SocialBindingVO[]>(() => {
  const enabledKeySet = new Set(enabledProviders.value.map(item => item.providerKey));
  return bindings.value.filter(
    item => !enabledKeySet.has(item.providerKey.trim().toLowerCase()),
  );
});

function formatBindingAccountSummary(binding: SocialBindingVO): string {
  const nickname = binding.externalNickname?.trim();
  const username = binding.externalUsername?.trim();
  if (nickname && username && nickname !== username) {
    return `${nickname} (${username})`;
  }
  return nickname || username || '已绑定外部账号';
}

async function loadSocialData(): Promise<void> {
  if (loading.value) {
    return;
  }
  loading.value = true;
  loadError.value = '';
  configWarning.value = '';
  actionError.value = '';

  try {
    const [bindingsResult, configResult] = await Promise.allSettled([
      getSocialBindings(),
      authStore.loginConfig ? Promise.resolve(authStore.loginConfig) : authStore.fetchLoginConfig(),
    ]);

    if (bindingsResult.status === 'rejected') {
      throw bindingsResult.reason;
    }
    bindings.value = bindingsResult.value;

    if (configResult.status === 'fulfilled') {
      loadedMetadata.value =
        configResult.value.loginExtensions.find(item => item.id === 'auth-social')?.metadata ?? null;
    } else {
      configWarning.value = '可用社交渠道清单拉取失败，当前仅展示已有绑定记录';
    }
  } catch (error) {
    loadError.value = resolveContextualErrorMessage(
      error,
      '加载社交账号绑定信息失败，请稍后重试',
    );
  } finally {
    loading.value = false;
  }
}

async function handleBind(provider: SocialPublicProviderVO): Promise<void> {
  if (bindingKey.value !== null || unbindingKey.value !== null) {
    return;
  }
  actionError.value = '';
  bindingKey.value = provider.providerKey;
  try {
    const result = await requestSocialAuthorize({
      providerKey: provider.providerKey,
      mode: 'bind',
      redirectUri: buildSocialCallbackRedirectUri(),
      postLoginRedirect: '/profile?tab=social',
    });
    redirectBrowserToAuthorizeUrl(result.authorizeUrl);
  } catch (error) {
    actionError.value = resolveContextualErrorMessage(
      error,
      `发起${provider.displayName}绑定授权失败，请稍后重试`,
    );
  } finally {
    bindingKey.value = null;
  }
}

async function handleUnbind(providerKey: string, label: string): Promise<void> {
  if (bindingKey.value !== null || unbindingKey.value !== null) {
    return;
  }
  actionError.value = '';
  unbindingKey.value = providerKey;
  try {
    await runConfirmedAction({
      title: '确认解绑社交账号',
      message: `解除绑定后将无法继续使用 ${label} 快捷登录当前管理后台账号，是否确认解除？`,
      confirmButtonText: '确认解绑',
      successMessage: `已解除 ${label} 绑定`,
      errorFallback: `解除 ${label} 绑定失败，请稍后重试`,
      execute: () => unbindSocialAccount(providerKey),
      onSuccess: async () => {
        await loadSocialData();
      },
    });
  } finally {
    unbindingKey.value = null;
  }
}

onMounted(() => {
  void loadSocialData();
});
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 超管跨租户观察态提示：强调绑定关系永远锁定本人归属租户 -->
    <div
      v-if="isCrossTenantObserving"
      data-testid="profile-social-observation-hint"
      role="status"
      class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--solid-warning)]"
    >
      <el-icon :size="14" class="mt-0.5 shrink-0"><WarningFilled /></el-icon>
      <span>社交账号绑定始终归属当前登录账号所属租户，不受工作租户切换影响</span>
    </div>

    <div
      v-if="loadError"
      data-testid="profile-social-load-error"
      role="alert"
      class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-[13px] text-[var(--solid-danger)]"
    >
      <span class="flex items-center gap-2">
        <el-icon :size="15" class="shrink-0"><Warning /></el-icon>
        <span>{{ loadError }}</span>
      </span>
      <el-button
        size="small"
        type="danger"
        plain
        :icon="RefreshRight"
        :loading="loading"
        @click="loadSocialData"
      >
        重新加载
      </el-button>
    </div>

    <div
      v-if="actionError || configWarning"
      role="alert"
      class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-xs text-[var(--solid-danger)]"
    >
      <el-icon :size="14" class="mt-0.5 shrink-0"><Warning /></el-icon>
      <span>{{ actionError || configWarning }}</span>
    </div>

    <div data-testid="profile-social-list" class="flex flex-col gap-2.5">
      <div
        v-for="{ provider, binding } in activeChannels"
        :key="provider.providerKey"
        :data-testid="`profile-social-item-${provider.providerKey}`"
        class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface px-4 py-3"
      >
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] text-ink"
          >
            <el-avatar
              v-if="binding && sanitizeExternalAvatarUrl(binding.externalAvatar)"
              :size="32"
              :src="sanitizeExternalAvatarUrl(binding.externalAvatar)"
              :alt="provider.displayName"
            />
            <SocialProviderIcon
              v-else
              :icon="provider.icon"
              :provider-type="provider.providerType"
            />
          </div>

          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium text-ink">{{ provider.displayName }}</span>
              <el-tag size="small" :type="binding ? 'success' : 'info'" effect="light">
                {{ binding ? '已绑定' : '未绑定' }}
              </el-tag>
            </div>
            <div v-if="binding" class="mt-0.5 text-xs text-ink-secondary">
              <span>{{ formatBindingAccountSummary(binding) }}</span>
              <span v-if="binding.boundTime" class="ml-2 font-mono-data text-ink-muted">
                绑定于 {{ binding.boundTime }}
              </span>
              <span v-if="binding.lastLoginTime" class="ml-2 font-mono-data text-ink-muted">
                最近登录 {{ binding.lastLoginTime }}
              </span>
            </div>
            <div v-else class="mt-0.5 text-xs text-ink-muted">
              绑定后可通过 {{ provider.displayName }} 快捷安全登录后台
            </div>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <el-button
            v-if="!binding"
            :data-testid="`profile-social-bind-${provider.providerKey}`"
            size="small"
            type="primary"
            plain
            :icon="Link"
            :loading="bindingKey === provider.providerKey"
            :disabled="loading || bindingKey !== null || unbindingKey !== null"
            @click="handleBind(provider)"
          >
            去绑定
          </el-button>
          <el-button
            v-else
            :data-testid="`profile-social-unbind-${provider.providerKey}`"
            size="small"
            type="danger"
            plain
            :loading="unbindingKey === provider.providerKey"
            :disabled="loading || bindingKey !== null || unbindingKey !== null"
            @click="handleUnbind(provider.providerKey, provider.displayName)"
          >
            解绑
          </el-button>
        </div>
      </div>

      <!-- 已绑定但当前运维已停用的历史渠道：单独归类展示且仅开放自解绑 -->
      <div v-if="disabledBindings.length > 0" class="mt-2 flex flex-col gap-2">
        <div class="text-xs font-medium text-ink-secondary">已停用历史绑定渠道</div>
        <div
          v-for="binding in disabledBindings"
          :key="`disabled-${binding.providerKey}`"
          :data-testid="`profile-social-item-${binding.providerKey}`"
          class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-border bg-[var(--solid-bg-subtle)] px-4 py-3"
        >
          <div class="flex min-w-0 items-center gap-3">
            <div
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-border bg-surface text-ink-secondary"
            >
              <el-avatar
                v-if="sanitizeExternalAvatarUrl(binding.externalAvatar)"
                :size="32"
                :src="sanitizeExternalAvatarUrl(binding.externalAvatar)"
                :alt="binding.providerKey"
              />
              <SocialProviderIcon v-else :provider-type="binding.providerType" />
            </div>

            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-medium text-ink">
                  {{ resolveSocialProviderLabel(binding.providerType, binding.providerKey) }}
                </span>
                <span class="font-mono-data text-xs text-ink-muted">({{ binding.providerKey }})</span>
                <el-tag size="small" type="warning" effect="light">渠道已停用 · 仅支持解绑</el-tag>
              </div>
              <div class="mt-0.5 text-xs text-ink-secondary">
                <span>{{ formatBindingAccountSummary(binding) }}</span>
                <span v-if="binding.boundTime" class="ml-2 font-mono-data text-ink-muted">
                  绑定于 {{ binding.boundTime }}
                </span>
              </div>
            </div>
          </div>

          <el-button
            :data-testid="`profile-social-unbind-${binding.providerKey}`"
            size="small"
            type="danger"
            plain
            :loading="unbindingKey === binding.providerKey"
            :disabled="loading || bindingKey !== null || unbindingKey !== null"
            @click="
              handleUnbind(
                binding.providerKey,
                resolveSocialProviderLabel(binding.providerType, binding.providerKey),
              )
            "
          >
            解绑
          </el-button>
        </div>
      </div>

      <div
        v-if="!loading && !loadError && activeChannels.length === 0 && disabledBindings.length === 0"
        class="rounded-[var(--solid-radius-md)] border border-border-subtle bg-[var(--solid-bg-subtle)] px-4 py-6 text-center text-xs text-ink-muted"
      >
        当前暂未配置可用的第三方社交登录渠道
      </div>
    </div>
  </div>
</template>
