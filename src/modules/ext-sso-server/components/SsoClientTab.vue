<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { CopyDocument, Key, Plus, Refresh } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengSecretOnceDialog,
  AtengTable,
  type AtengTableInstance,
  type SecretOnceItem,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteSsoClient,
  getSsoClientPage,
  revokeSsoClientSecondarySecret,
  rotateSsoClientSecret,
  updateSsoClientStatus,
  type SsoClientPageQuery,
  type SsoClientSecretOnceVO,
  type SsoClientStatus,
  type SsoClientVO,
  type SsoSecretGraceHours,
} from '../api/sso-server';
import {
  SSO_CLIENT_STATUS_OPTIONS,
  SSO_CLIENT_TYPE_OPTIONS,
  SSO_SERVER_PERMS,
  copyPlainText,
  formatGraceRemaining,
  hasActiveSecondarySecret,
  resolveClientStatusMeta,
  resolveClientTypeMeta,
} from '../ssoServerHelper';
import SsoClientFormDrawer from './SsoClientFormDrawer.vue';
import SsoClientIntegrationDialog from './SsoClientIntegrationDialog.vue';
import SsoSecretRotateDialog from './SsoSecretRotateDialog.vue';

/**
 * 统一身份源客户端应用管理页签（Tab 1）：
 * 支持分页检索、新增/编辑抽屉、`CONFIDENTIAL`/`PUBLIC` 约束联动、状态开关切换、
 * 双密钥宽限轮换、副密钥即时作废、只读接入摘要与 `[U33]` 一次性明文密钥弹窗展示。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoClientTab' });

const props = defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

interface SsoSecretOnceState {
  action: 'create' | 'rotate';
  clientId: string;
  clientName: string;
  plainSecret: string;
  secondarySecretExpireTime?: string | null;
}

const STORAGE_KEY = 'ext:table:ext-sso-server-clients';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'allowedScopes', 'createTime'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<SsoClientVO>>();
const statusUpdatingId = ref<string>('');

const formDrawerVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeClientRecordId = ref<string | undefined>(undefined);

const rotateDialogVisible = ref<boolean>(false);
const rotateTarget = ref<SsoClientVO | null>(null);
const rotateLoading = ref<boolean>(false);

const integrationDialogVisible = ref<boolean>(false);
const integrationClient = ref<SsoClientVO | null>(null);

const secretOnceVisible = ref<boolean>(false);
const secretOncePayload = ref<SsoSecretOnceState | null>(null);

const canUpdate = computed<boolean>(() => authStore.hasPermission(SSO_SERVER_PERMS.UPDATE));

const pagination = usePagination<SsoClientVO, SsoClientPageQuery>(
  params => getSsoClientPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      keyword: undefined,
      clientType: undefined,
      status: undefined,
    },
  },
);

const secretOnceTitle = computed<string>(() => {
  if (!secretOncePayload.value) {
    return '客户端密钥仅展示一次';
  }
  return secretOncePayload.value.action === 'create'
    ? `客户端创建成功 · ${secretOncePayload.value.clientName}`
    : `客户端密钥已轮换 · ${secretOncePayload.value.clientName}`;
});

const secretOnceItems = computed<SecretOnceItem[]>(() => {
  const payload = secretOncePayload.value;
  if (!payload) {
    return [];
  }
  return [
    {
      key: 'clientId',
      label: 'Client ID（客户端标识）',
      value: payload.clientId,
      description: `应用名称：${payload.clientName}`,
    },
    {
      key: 'plainSecret',
      label: 'Client Secret（一次性明文密钥）',
      value: payload.plainSecret,
      description: '仅支持通过 client_secret_basic / client_secret_post 在 /oauth2/token 换取令牌',
    },
  ];
});

function asClientRow(row: unknown): SsoClientVO {
  return row as SsoClientVO;
}

function clearSecretOnceMemory(): void {
  secretOncePayload.value = null;
}

function showOneTimeSecret(
  action: 'create' | 'rotate',
  payload: SsoClientSecretOnceVO,
): void {
  const secret = payload.plainSecret?.trim();
  if (!secret) {
    return;
  }
  secretOncePayload.value = {
    action,
    clientId: payload.client.clientId,
    clientName: payload.client.clientName,
    plainSecret: secret,
    secondarySecretExpireTime: payload.client.secondarySecretExpireTime,
  };
  secretOnceVisible.value = true;
}

function openCreateDrawer(): void {
  formMode.value = 'create';
  activeClientRecordId.value = undefined;
  formDrawerVisible.value = true;
}

function openEditDrawer(row: SsoClientVO): void {
  formMode.value = 'edit';
  activeClientRecordId.value = row.id;
  formDrawerVisible.value = true;
}

function openRotateDialog(row: SsoClientVO): void {
  rotateTarget.value = row;
  rotateDialogVisible.value = true;
}

function openIntegrationDialog(client: SsoClientVO | null): void {
  integrationClient.value = client;
  integrationDialogVisible.value = true;
}

async function handleClientCreated(created: SsoClientSecretOnceVO): Promise<void> {
  if (created.plainSecret?.trim()) {
    showOneTimeSecret('create', created);
  } else {
    ElMessage.success(`已创建公开客户端【${created.client.clientName}】`);
  }
  await pagination.refresh();
}

async function handleClientSaved(): Promise<void> {
  await pagination.refresh();
}

async function handleConfirmRotate(graceHours: SsoSecretGraceHours): Promise<void> {
  if (!rotateTarget.value || rotateLoading.value) {
    return;
  }
  rotateLoading.value = true;
  try {
    const rotated = await rotateSsoClientSecret(rotateTarget.value.id, { graceHours });
    rotateDialogVisible.value = false;
    if (rotated.plainSecret?.trim()) {
      showOneTimeSecret('rotate', rotated);
    } else {
      ElMessage.success('已轮换客户端密钥');
    }
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '轮换客户端密钥失败，请稍后重试'));
    }
  } finally {
    rotateLoading.value = false;
  }
}

async function handleRevokeSecondary(row: SsoClientVO): Promise<void> {
  await runConfirmedAction({
    title: '立即作废副密钥确认',
    message: `确认立即作废客户端【${row.clientName}】当前宽限期内的副密钥吗？作废后仍在使用旧密钥换取令牌的请求将立即失效。`,
    confirmButtonText: '确认作废',
    successMessage: `已立即作废客户端【${row.clientName}】的副密钥`,
    errorFallback: '作废副密钥失败，请稍后重试',
    execute: async () => {
      await revokeSsoClientSecondarySecret(row.id);
    },
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleToggleStatus(row: SsoClientVO, checked: boolean): Promise<void> {
  if (!canUpdate.value || statusUpdatingId.value === row.id) {
    return;
  }
  const previousStatus: SsoClientStatus = row.status;
  const nextStatus: SsoClientStatus = checked ? 0 : 1;
  if (previousStatus === nextStatus) {
    return;
  }
  row.status = nextStatus;
  statusUpdatingId.value = row.id;
  try {
    await updateSsoClientStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 0 ? `已启用客户端【${row.clientName}】` : `已停用客户端【${row.clientName}】并吊销活跃令牌`,
    );
    await pagination.refresh();
  } catch (error) {
    row.status = previousStatus;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换客户端状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteClient(row: SsoClientVO): Promise<void> {
  await runConfirmedAction({
    title: '删除 OIDC 客户端确认',
    message: `确认删除客户端【${row.clientName}】(${row.clientId}) 吗？删除后该客户端将立即停止签发新令牌并级联吊销现有活跃会话。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除客户端【${row.clientName}】`,
    errorFallback: '删除客户端失败，请稍后重试',
    execute: () => deleteSsoClient(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

onBeforeUnmount(() => {
  clearSecretOnceMemory();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="sso-client-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="props.tableAutoHeight"
      :auto-height-mode="props.tableAutoHeightMode"
      empty-description="暂无统一身份源客户端应用"
      search-empty-description="未检索到匹配的 OIDC 客户端"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="关键字" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              data-testid="sso-client-query-keyword"
              clearable
              placeholder="客户端名称或 clientId"
            />
          </el-form-item>

          <el-form-item label="客户端类型" prop="clientType">
            <el-select
              v-model="pagination.query.clientType"
              data-testid="sso-client-query-type"
              clearable
              placeholder="全部类型"
            >
              <el-option
                v-for="item in SSO_CLIENT_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="sso-client-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in SSO_CLIENT_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button
          v-permission="SSO_SERVER_PERMS.CREATE"
          data-testid="sso-client-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建客户端
        </el-button>
        <el-button
          data-testid="sso-client-discovery-btn"
          :icon="Key"
          @click="openIntegrationDialog(null)"
        >
          Discovery 与 JWKS
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="主键 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asClientRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="clientName" label="应用名称" min-width="152" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate font-medium text-ink">{{ asClientRow(row).clientName }}</span>
            <el-tag
              v-if="asClientRow(row).allowCrossTenant"
              size="small"
              type="warning"
              effect="light"
              class="shrink-0"
            >
              跨租户
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="clientId" label="Client ID" width="224" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1">
            <span class="truncate font-mono-data text-xs text-ink">{{ asClientRow(row).clientId }}</span>
            <el-button
              type="primary"
              link
              size="small"
              aria-label="复制 Client ID"
              :icon="CopyDocument"
              @click="copyPlainText(asClientRow(row).clientId, '已复制 Client ID')"
            />
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="clientType" label="类型" width="92" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveClientTypeMeta(asClientRow(row).clientType).tagType"
            :effect="resolveClientTypeMeta(asClientRow(row).clientType).effect"
          >
            {{ resolveClientTypeMeta(asClientRow(row).clientType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="secretMask" label="主密钥掩码" width="160">
        <template #default="{ row }">
          <code v-if="asClientRow(row).secretMask" class="font-mono-data text-xs text-ink">
            {{ asClientRow(row).secretMask }}
          </code>
          <span v-else class="text-xs text-ink-secondary">无密钥 (PKCE)</span>
        </template>
      </el-table-column>

      <el-table-column
        prop="secondarySecretMask"
        label="副密钥宽限"
        min-width="168"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div
            v-if="hasActiveSecondarySecret(asClientRow(row))"
            class="flex items-center gap-1.5 whitespace-nowrap"
          >
            <el-tooltip
              :content="
                asClientRow(row).secondarySecretExpireTime
                  ? `截止时间：${asClientRow(row).secondarySecretExpireTime}`
                  : '副密钥宽限有效中'
              "
              placement="top"
            >
              <el-tag size="small" type="warning" effect="light" class="tabular-nums">
                {{ formatGraceRemaining(asClientRow(row).secondarySecretExpireTime) }}
              </el-tag>
            </el-tooltip>
            <el-button
              v-permission="SSO_SERVER_PERMS.ROTATE_SECRET"
              :data-testid="`sso-client-revoke-secondary-btn-${asClientRow(row).id}`"
              type="danger"
              link
              size="small"
              class="shrink-0"
              @click="handleRevokeSecondary(asClientRow(row))"
            >
              作废
            </el-button>
          </div>
          <span v-else class="text-xs text-ink-secondary">无</span>
        </template>
      </el-table-column>

      <el-table-column prop="allowedScopes" label="允许 Scope" min-width="148">
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asClientRow(row).allowedScopes.join(', ') }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="90" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-switch
            :model-value="asClientRow(row).status === 0"
            :aria-label="`切换客户端 ${asClientRow(row).clientName} 状态（${resolveClientStatusMeta(asClientRow(row).status).label}）`"
            :loading="statusUpdatingId === asClientRow(row).id"
            :disabled="!canUpdate || statusUpdatingId === asClientRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asClientRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asClientRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="192" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-sso-server-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              :data-testid="`sso-client-integrate-btn-${asClientRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openIntegrationDialog(asClientRow(row))"
            >
              接入
            </el-button>
            <el-button
              v-permission="SSO_SERVER_PERMS.UPDATE"
              :data-testid="`sso-client-edit-btn-${asClientRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asClientRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="asClientRow(row).clientType === 'CONFIDENTIAL'"
              v-permission="SSO_SERVER_PERMS.ROTATE_SECRET"
              :data-testid="`sso-client-rotate-btn-${asClientRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="openRotateDialog(asClientRow(row))"
            >
              轮换
            </el-button>
            <el-button
              v-permission="SSO_SERVER_PERMS.DELETE"
              :data-testid="`sso-client-delete-btn-${asClientRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleDeleteClient(asClientRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <SsoClientFormDrawer
      v-model="formDrawerVisible"
      :mode="formMode"
      :client-record-id="activeClientRecordId"
      @created="handleClientCreated"
      @saved="handleClientSaved"
    />

    <SsoSecretRotateDialog
      v-model="rotateDialogVisible"
      :client-name="rotateTarget?.clientName ?? ''"
      :client-id="rotateTarget?.clientId ?? ''"
      :loading="rotateLoading"
      @confirm="handleConfirmRotate"
    />

    <SsoClientIntegrationDialog
      v-model="integrationDialogVisible"
      :client="integrationClient"
    />

    <AtengSecretOnceDialog
      v-model="secretOnceVisible"
      data-testid="sso-client-secret-once-dialog"
      :title="secretOnceTitle"
      warning-title="请立即保存客户端凭据，明文密钥仅此一次展示"
      warning-description="关闭弹窗后服务端与当前浏览器将不再保留原始密钥；如遗失请重新执行密钥轮换。"
      :items="secretOnceItems"
      :show-copy-all="true"
      confirm-close-text="我已妥善保存并关闭"
      @clear="clearSecretOnceMemory"
      @closed="clearSecretOnceMemory"
    >
      <template v-if="secretOncePayload?.secondarySecretExpireTime" #extra>
        <p
          data-testid="sso-secret-once-grace-hint"
          class="m-0 rounded-[var(--solid-radius-sm)] border border-[var(--solid-primary-border)] bg-[var(--solid-primary-soft)] px-3 py-2 text-xs text-ink-regular"
        >
          旧主密钥已下沉为宽限副密钥，宽限截止时间：
          <strong class="font-mono-data text-ink">{{ secretOncePayload.secondarySecretExpireTime }}</strong>
          ，宽限期内新旧密钥均可换取令牌。
        </p>
      </template>
    </AtengSecretOnceDialog>
  </div>
</template>

<style scoped>
.ext-sso-server-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
