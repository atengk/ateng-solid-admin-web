<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElIcon,
  ElInput,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { Lock, Refresh, RefreshRight } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  MFA_RECOVERY_LOW_THRESHOLD,
  formatEnforcePolicyMeta,
  getMfaAdminPage,
  getMfaAdminPolicy,
  resetUserMfa,
  type MfaAdminPageQuery,
  type MfaAdminPolicyVO,
  type MfaAdminRecordVO,
} from '../api';

/**
 * 管理台已启用 MFA 用户台账与紧急重置主视图（ext/auth-mfa/index · 菜单 54000）：
 * 顶部只读展示全局安全策略徽标与豁免模式；主台账基于 ext_user_mfa 展示绑定概览与低恢复码告警，
 * 禁止管理台自重置本人 MFA，并支持二次确认重置他人 MFA 后强退全端在线会话。
 *
 * @author Ateng
 * @since 2026-12-11
 */
defineOptions({ name: 'ExtAuthMfa' });

const STORAGE_KEY = 'ext:table:ext-auth-mfa';
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<MfaAdminRecordVO>>();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const policy = ref<MfaAdminPolicyVO | null>(null);
const policyLoading = ref<boolean>(false);
const policyError = ref<string>('');
const resettingUserId = ref<string>('');

const canResetMfa = computed<boolean>(() => authStore.hasPermission('ext:auth-mfa:reset'));
const policyMeta = computed(() => formatEnforcePolicyMeta(policy.value?.enforcePolicy));

const pagination = usePagination<MfaAdminRecordVO, MfaAdminPageQuery>(
  params => getMfaAdminPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      keyword: undefined,
    },
  },
);

function asRecord(row: unknown): MfaAdminRecordVO {
  return row as MfaAdminRecordVO;
}

function isSelfRow(row: MfaAdminRecordVO): boolean {
  const currentUserId = authStore.user?.userId?.trim();
  return Boolean(currentUserId) && row.userId.trim() === currentUserId;
}

function resolveRecoveryTagType(remaining: number): 'danger' | 'warning' | 'success' {
  if (remaining <= 0) {
    return 'danger';
  }
  if (remaining <= MFA_RECOVERY_LOW_THRESHOLD) {
    return 'warning';
  }
  return 'success';
}

async function loadPolicy(): Promise<void> {
  policyLoading.value = true;
  policyError.value = '';
  try {
    policy.value = await getMfaAdminPolicy();
  } catch (error) {
    policyError.value = resolveContextualErrorMessage(error, '加载全局 MFA 安全策略失败');
  } finally {
    policyLoading.value = false;
  }
}

async function handleManualRefresh(): Promise<void> {
  await Promise.all([loadPolicy(), pagination.refresh()]);
}

async function handleResetUserMfa(row: MfaAdminRecordVO): Promise<void> {
  if (!canResetMfa.value || isSelfRow(row) || resettingUserId.value === row.userId) {
    return;
  }
  const displayName = row.nickname?.trim() || row.username?.trim() || row.userId;
  resettingUserId.value = row.userId;
  try {
    await runConfirmedAction({
      title: '紧急重置用户 MFA 确认',
      message: `确定要重置用户【${displayName}】的多因素认证吗？重置后将立即清空其 TOTP 密钥及全部恢复码，并强制退出该用户当前全部在线会话。`,
      confirmButtonText: '确认重置并强退',
      successMessage: `已重置用户【${displayName}】的 MFA 并强退在线会话`,
      errorFallback: '重置用户 MFA 失败，请稍后重试',
      execute: () => resetUserMfa(row.userId),
      onSuccess: async () => {
        await pagination.refresh();
      },
    });
  } finally {
    resettingUserId.value = '';
  }
}

onMounted(() => {
  void loadPolicy();
});
</script>

<template>
  <section data-testid="mfa-admin-page" :class="pageContainerClass">
    <!-- 顶部全局安全策略只读摘要栏 -->
    <div
      v-loading="policyLoading"
      data-testid="mfa-admin-policy-bar"
      class="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-2.5 text-xs text-ink-secondary"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span class="inline-flex items-center gap-1.5 font-medium text-ink">
          <el-icon :size="14" class="text-primary"><Lock /></el-icon>
          <span>全局 MFA 安全策略：</span>
        </span>
        <el-tag
          data-testid="mfa-admin-policy-tag"
          size="small"
          :type="policyMeta.tagType"
          effect="light"
        >
          {{ policyMeta.label }}
        </el-tag>
        <span>{{ policyMeta.description }}</span>
        <span v-if="policyError" class="text-[var(--solid-danger)]">（{{ policyError }}）</span>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span v-if="(policy?.exemptGrantTypes.length ?? 0) > 0" class="text-ink-muted">
          豁免主授权：
          <strong class="font-mono-data text-ink">
            {{ policy?.exemptGrantTypes.join('、') }}
          </strong>
        </span>
        <span v-else class="text-ink-muted">已启用的管理员台账（不含密钥与恢复码明文）</span>
      </div>
    </div>

    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="mfa-admin-table"
      row-key="userId"
      :storage-key="STORAGE_KEY"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="当前工作租户暂无已启用多因素认证的用户"
      search-empty-description="未检索到匹配的用户 MFA 绑定记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="账号/昵称" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              data-testid="mfa-admin-keyword-input"
              clearable
              placeholder="请输入账号或昵称关键字"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button :icon="Refresh" @click="handleManualRefresh">刷新</el-button>
      </template>

      <el-table-column prop="username" label="登录账号" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data font-medium text-ink">
            {{ asRecord(row).username || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="nickname" label="用户昵称" min-width="130" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="text-ink">{{ asRecord(row).nickname || '--' }}</span>
            <el-tag v-if="isSelfRow(asRecord(row))" size="small" type="info" effect="plain">
              当前账号
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="deptName" label="归属部门" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-ink-secondary">{{ asRecord(row).deptName || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="boundTime" label="绑定时间" width="168">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRecord(row).boundTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="lastVerifiedTime" label="最近验证时间" width="168">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asRecord(row).lastVerifiedTime || '暂无验证记录' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remainingRecoveryCodes" label="剩余恢复码" width="124" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveRecoveryTagType(asRecord(row).remainingRecoveryCodes)"
            effect="light"
            class="tabular-nums"
          >
            {{ asRecord(row).remainingRecoveryCodes }} 组
            {{ asRecord(row).remainingRecoveryCodes <= MFA_RECOVERY_LOW_THRESHOLD ? '· 低' : '' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column v-if="canResetMfa" label="操作" width="120" fixed="right" align="center">
        <template #default="{ row }">
          <el-tooltip
            :disabled="!isSelfRow(asRecord(row))"
            content="不能在管理台重置本人 MFA，请前往个人中心操作"
            placement="top"
          >
            <span class="inline-flex">
              <el-button
                v-permission="'ext:auth-mfa:reset'"
                :data-testid="`mfa-admin-reset-btn-${asRecord(row).userId}`"
                type="danger"
                link
                size="small"
                :icon="RefreshRight"
                :loading="resettingUserId === asRecord(row).userId"
                :disabled="isSelfRow(asRecord(row)) || resettingUserId === asRecord(row).userId"
                @click="handleResetUserMfa(asRecord(row))"
              >
                重置 MFA
              </el-button>
            </span>
          </el-tooltip>
        </template>
      </el-table-column>
    </AtengTable>
  </section>
</template>
