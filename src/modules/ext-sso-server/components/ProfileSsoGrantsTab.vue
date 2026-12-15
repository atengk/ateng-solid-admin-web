<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElButton, ElEmpty, ElIcon, ElSkeleton, ElTag } from 'element-plus';
import { RefreshRight, Warning, WarningFilled } from '@element-plus/icons-vue';
import type { PersonalProfileVO } from '@/api/auth';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import type { SolidSlotContext } from '@/extensions/types';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getPersonalSsoGrants,
  revokePersonalSsoGrant,
  type SsoPersonalGrantVO,
} from '../api/sso-server';
import { resolveScopeMeta, validateLogoUrl } from '../ssoServerHelper';

/**
 * 个人中心 `profile-tab` 「已授权应用」页签：
 * 面向含零菜单员工在内的全员开放，展示本人已授权接入的外部 OIDC 应用清单并支持一键自助撤销授权
 * （级联吊销对应应用下的全部活跃令牌家族）。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'ProfileSsoGrantsTab' });

const props = defineProps<{
  /** 登录后扩展只读能力上下文。 */
  context?: SolidSlotContext;
  /** 个人中心完整档案数据。 */
  profile?: PersonalProfileVO | null;
}>();

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const loading = ref<boolean>(false);
const loadError = ref<string>('');
const grants = ref<SsoPersonalGrantVO[]>([]);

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

function hasValidLogo(url?: string | null): boolean {
  const trimmed = url?.trim();
  return Boolean(trimmed) && validateLogoUrl(trimmed) === undefined;
}

function getAppMonogram(item: SsoPersonalGrantVO): string {
  const name = item.clientName?.trim() || item.clientId;
  return name.slice(0, 1).toUpperCase();
}

async function loadMyGrants(): Promise<void> {
  if (loading.value) {
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    grants.value = await getPersonalSsoGrants();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      loadError.value = resolveContextualErrorMessage(
        error,
        '获取已授权应用列表失败，请稍后重试',
      );
    }
  } finally {
    loading.value = false;
  }
}

async function handleRevokeMine(item: SsoPersonalGrantVO): Promise<void> {
  const appTitle = item.clientName?.trim() || item.clientId;
  await runConfirmedAction({
    title: '撤销应用授权确认',
    message: `确认撤销对应用【${appTitle}】的登录授权吗？撤销后该应用的活跃会话与刷新令牌将立即失效，下次登录需重新确认授权。`,
    confirmButtonText: '确认撤销授权',
    successMessage: `已撤销对【${appTitle}】的授权`,
    errorFallback: '撤销应用授权失败，请稍后重试',
    execute: () => revokePersonalSsoGrant(item.id),
    onSuccess: async () => {
      await loadMyGrants();
    },
  });
}

onMounted(() => {
  void loadMyGrants();
});
</script>

<template>
  <div data-testid="profile-sso-grants-tab" class="flex flex-col gap-3">
    <div
      v-if="isCrossTenantObserving"
      data-testid="profile-sso-grants-observation-hint"
      role="status"
      class="flex items-start gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-warning-border)] bg-[var(--solid-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--solid-warning)]"
    >
      <el-icon :size="14" class="mt-0.5 shrink-0"><WarningFilled /></el-icon>
      <span>已授权应用记录始终强绑定至当前账号真实归属租户，不受工作租户观察态切换影响</span>
    </div>

    <div
      v-if="loadError"
      data-testid="profile-sso-grants-error"
      role="alert"
      class="flex items-center justify-between gap-2 rounded-[var(--solid-radius-md)] border border-[var(--solid-danger-border)] bg-[var(--solid-danger-soft)] px-3 py-2 text-[13px] text-[var(--solid-danger)]"
    >
      <span class="flex items-center gap-2">
        <el-icon :size="15"><Warning /></el-icon>
        <span>{{ loadError }}</span>
      </span>
      <el-button
        data-testid="profile-sso-grants-retry-btn"
        size="small"
        type="danger"
        plain
        :icon="RefreshRight"
        :loading="loading"
        @click="loadMyGrants"
      >
        重新加载
      </el-button>
    </div>

    <div
      v-if="loading && grants.length === 0"
      class="rounded-[var(--solid-radius-md)] border border-border bg-surface p-4"
    >
      <el-skeleton :rows="4" animated />
    </div>

    <div
      v-else-if="grants.length === 0"
      data-testid="profile-sso-grants-empty"
      class="rounded-[var(--solid-radius-md)] border border-border bg-surface p-6"
    >
      <el-empty description="暂未授权任何外部应用使用当前账号单点登录" />
    </div>

    <div v-else class="flex flex-col gap-3">
      <article
        v-for="item in grants"
        :key="item.id"
        :data-testid="`profile-sso-grant-card-${item.id}`"
        class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface p-4 sm:flex-row sm:items-start sm:justify-between"
      >
        <div class="flex min-w-0 flex-1 items-start gap-3">
          <img
            v-if="hasValidLogo(item.logoUrl)"
            :src="item.logoUrl || ''"
            :alt="`${item.clientName || item.clientId} 应用图标`"
            class="h-10 w-10 shrink-0 rounded-[var(--solid-radius-md)] border border-border object-contain p-1"
          />
          <div
            v-else
            aria-hidden="true"
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--solid-radius-md)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] text-sm font-bold text-primary"
          >
            {{ getAppMonogram(item) }}
          </div>

          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-semibold text-ink">
                {{ item.clientName || item.clientId }}
              </span>
              <code class="font-mono-data text-xs text-ink-secondary">{{ item.clientId }}</code>
            </div>

            <p v-if="item.description" class="m-0 text-xs leading-relaxed text-ink-secondary">
              {{ item.description }}
            </p>

            <div class="flex flex-wrap items-center gap-1.5">
              <el-tag
                v-for="scope in item.grantedScopes"
                :key="scope"
                size="small"
                type="info"
                effect="plain"
              >
                {{ resolveScopeMeta(scope).label }}
              </el-tag>
            </div>

            <div class="tabular-nums text-xs text-ink-muted">
              授权时间：{{ item.grantedTime || '--' }}
            </div>
          </div>
        </div>

        <div class="flex shrink-0 items-center justify-end">
          <el-button
            :data-testid="`profile-sso-grant-revoke-btn-${item.id}`"
            type="danger"
            plain
            size="small"
            @click="handleRevokeMine(item)"
          >
            撤销授权
          </el-button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped></style>
