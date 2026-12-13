<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { Plus, Refresh } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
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
  deleteOpenWebhook,
  getOpenWebhookPage,
  resetOpenWebhookCircuit,
  revokeOpenWebhookSecondarySecret,
  rotateOpenWebhookSecret,
  testOpenWebhook,
  updateOpenWebhookStatus,
  type GracePeriodHours,
  type OpenAppVO,
  type OpenWebhookEventDefinition,
  type OpenWebhookPageQuery,
  type OpenWebhookSecretCreatedVO,
  type OpenWebhookTestResultVO,
  type OpenWebhookToggleStatus,
  type OpenWebhookVO,
} from '../api/openPlatform';
import {
  OPEN_PLATFORM_PERMS,
  WEBHOOK_STATUS_OPTIONS,
  formatSecondaryGraceRemaining,
  resolveWebhookStatusMeta,
} from '../openPlatformHelper';
import OpenSecretOnceDialog, { type OneTimeSecretPayload } from './OpenSecretOnceDialog.vue';
import OpenWebhookFormDrawer from './OpenWebhookFormDrawer.vue';
import OpenWebhookTestDrawer from './OpenWebhookTestDrawer.vue';
import SecretRotateDialog from './SecretRotateDialog.vue';

/**
 * 出站 Webhook 订阅治理页签（Tab 2）：
 * 支持按名称/关联应用/状态检索、新增/编辑（弱关联应用可空）、测试推送诊断、
 * 双密钥轮换与副密钥吊销、熔断跳过次数红标展示及手动重置熔断。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenWebhookTab' });

const props = defineProps<{
  /** 服务端注册的可订阅事件目录。 */
  eventTypes: readonly OpenWebhookEventDefinition[];
  /** 事件目录加载状态。 */
  eventTypesLoading?: boolean;
  /** 本租户可选开放应用清单。 */
  appOptions: readonly OpenAppVO[];
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-open-platform-webhooks';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'timeoutMs', 'createTime'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<OpenWebhookVO>>();

const formDrawerVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeWebhookId = ref<string | undefined>(undefined);

const rotateDialogVisible = ref<boolean>(false);
const rotateTarget = ref<OpenWebhookVO | null>(null);
const rotateLoading = ref<boolean>(false);

const secretOnceVisible = ref<boolean>(false);
const secretOncePayload = ref<OneTimeSecretPayload | null>(null);

const testDrawerVisible = ref<boolean>(false);
const testDrawerWebhookName = ref<string>('');
const testDrawerLoading = ref<boolean>(false);
const testDrawerResult = ref<OpenWebhookTestResultVO | null>(null);
const testDrawerError = ref<string>('');

const hasRowActions = computed<boolean>(() =>
  authStore.hasPermission([OPEN_PLATFORM_PERMS.WEBHOOK, OPEN_PLATFORM_PERMS.ROTATE_SECRET]),
);

const pagination = usePagination<OpenWebhookVO, OpenWebhookPageQuery>(
  params => getOpenWebhookPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      webhookName: undefined,
      appId: undefined,
      status: undefined,
    },
  },
);

function asWebhookRow(row: unknown): OpenWebhookVO {
  return row as OpenWebhookVO;
}

function openCreateDrawer(): void {
  formMode.value = 'create';
  activeWebhookId.value = undefined;
  formDrawerVisible.value = true;
}

function openEditDrawer(row: OpenWebhookVO): void {
  formMode.value = 'edit';
  activeWebhookId.value = row.id;
  formDrawerVisible.value = true;
}

function openRotateDialog(row: OpenWebhookVO): void {
  rotateTarget.value = row;
  rotateDialogVisible.value = true;
}

function showOneTimeSecret(
  action: 'create' | 'rotate',
  created: OpenWebhookSecretCreatedVO,
): void {
  secretOncePayload.value = {
    kind: 'webhook',
    action,
    targetName: created.webhookName,
    secret: created.webhookSecret,
    secondarySecretExpireTime: created.secondarySecretExpireTime,
  };
  secretOnceVisible.value = true;
}

function handleSecretOnceCleared(): void {
  secretOncePayload.value = null;
}

async function handleWebhookCreated(created: OpenWebhookSecretCreatedVO): Promise<void> {
  showOneTimeSecret('create', created);
  await pagination.refresh();
}

async function handleWebhookSaved(): Promise<void> {
  await pagination.refresh();
}

async function handleConfirmRotate(gracePeriodHours: GracePeriodHours): Promise<void> {
  if (!rotateTarget.value || rotateLoading.value) {
    return;
  }
  rotateLoading.value = true;
  try {
    const rotated = await rotateOpenWebhookSecret(rotateTarget.value.id, { gracePeriodHours });
    rotateDialogVisible.value = false;
    showOneTimeSecret('rotate', rotated);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '轮换 Webhook 密钥失败，请稍后重试'));
    }
  } finally {
    rotateLoading.value = false;
  }
}

async function handleRevokeSecondary(row: OpenWebhookVO): Promise<void> {
  await runConfirmedAction({
    title: '吊销 Webhook 副密钥确认',
    message: `确认立即吊销订阅【${row.webhookName}】宽限期内的副密钥吗？吊销后出站请求将仅携带主密钥签名。`,
    confirmButtonText: '确认立即吊销',
    successMessage: `已吊销订阅【${row.webhookName}】的副密钥`,
    errorFallback: '吊销 Webhook 副密钥失败，请稍后重试',
    execute: () => revokeOpenWebhookSecondarySecret(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleTestDelivery(row: OpenWebhookVO): Promise<void> {
  testDrawerWebhookName.value = row.webhookName;
  testDrawerLoading.value = true;
  testDrawerResult.value = null;
  testDrawerError.value = '';
  testDrawerVisible.value = true;
  try {
    testDrawerResult.value = await testOpenWebhook(row.id);
  } catch (error) {
    testDrawerError.value = resolveContextualErrorMessage(
      error,
      '测试推送请求执行失败，请检查目标地址与网络连通性',
    );
  } finally {
    testDrawerLoading.value = false;
  }
}

async function handleResetCircuit(row: OpenWebhookVO): Promise<void> {
  if (row.status !== 'CIRCUIT_OPEN') {
    return;
  }
  await runConfirmedAction({
    title: '重置 Webhook 熔断确认',
    message: `确认手动复位订阅【${row.webhookName}】的熔断状态吗？复位后状态将恢复为正常启用并清零连续失败与跳过计数（${row.skippedCount} 次）。建议先使用“测试”确认对端已恢复接收。`,
    confirmButtonText: '确认重置熔断',
    successMessage: `已复位订阅【${row.webhookName}】的熔断状态`,
    errorFallback: '重置 Webhook 熔断失败，请稍后重试',
    execute: () => resetOpenWebhookCircuit(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleToggleStatus(row: OpenWebhookVO): Promise<void> {
  const nextStatus: OpenWebhookToggleStatus =
    row.status === 'DISABLED' ? 'ACTIVE' : 'DISABLED';
  const actionLabel = nextStatus === 'ACTIVE' ? '启用' : '停用';
  await runConfirmedAction({
    title: `${actionLabel} Webhook 订阅确认`,
    message: `确认将订阅【${row.webhookName}】状态切换为「${actionLabel}」吗？`,
    confirmButtonText: `确认${actionLabel}`,
    successMessage: `已${actionLabel}订阅【${row.webhookName}】`,
    errorFallback: `${actionLabel} Webhook 订阅失败，请稍后重试`,
    execute: () => updateOpenWebhookStatus(row.id, nextStatus),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleDeleteWebhook(row: OpenWebhookVO): Promise<void> {
  await runConfirmedAction({
    title: '删除 Webhook 订阅确认',
    message: `确认删除出站 Webhook 订阅【${row.webhookName}】吗？删除后将不再向该地址投递任何事件通知。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除订阅【${row.webhookName}】`,
    errorFallback: '删除 Webhook 订阅失败，请稍后重试',
    execute: () => deleteOpenWebhook(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="open-webhook-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无出站 Webhook 订阅端点"
      search-empty-description="未检索到匹配的 Webhook 订阅"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="订阅名称" prop="webhookName">
            <el-input
              v-model="pagination.query.webhookName"
              data-testid="open-webhook-query-name"
              clearable
              placeholder="请输入订阅名称关键字"
            />
          </el-form-item>

          <el-form-item label="关联应用" prop="appId">
            <el-select
              v-model="pagination.query.appId"
              data-testid="open-webhook-query-app"
              clearable
              filterable
              placeholder="全部关联应用"
            >
              <el-option
                v-for="app in props.appOptions"
                :key="app.id"
                :label="app.appName"
                :value="app.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="端点状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="open-webhook-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in WEBHOOK_STATUS_OPTIONS"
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
          v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
          data-testid="open-webhook-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建订阅
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="订阅 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asWebhookRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="webhookName" label="订阅名称" min-width="116" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asWebhookRow(row).webhookName }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="appName" label="关联应用" min-width="104" show-overflow-tooltip>
        <template #default="{ row }">
          <span v-if="asWebhookRow(row).appName" class="text-xs text-ink">
            {{ asWebhookRow(row).appName }}
          </span>
          <el-tag v-else size="small" type="info" effect="plain">独立订阅</el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="targetUrlMasked" label="回调地址" min-width="136" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asWebhookRow(row).targetUrlMasked || asWebhookRow(row).targetUrl }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="subscribedEvents"
        label="订阅事件"
        min-width="148"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tooltip
            v-if="asWebhookRow(row).subscribedEvents.length > 0"
            :content="asWebhookRow(row).subscribedEvents.join('、')"
            placement="top"
          >
            <div class="inline-flex max-w-full items-center gap-1">
              <el-tag size="small" type="primary" effect="plain" class="font-mono-data">
                {{ asWebhookRow(row).subscribedEvents[0] }}
              </el-tag>
              <el-tag
                v-if="asWebhookRow(row).subscribedEvents.length > 1"
                size="small"
                type="info"
                effect="light"
                class="tabular-nums"
              >
                +{{ asWebhookRow(row).subscribedEvents.length - 1 }}
              </el-tag>
            </div>
          </el-tooltip>
          <span v-else class="text-xs text-ink-secondary">--</span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="端点状态" width="112" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            :data-testid="`open-webhook-status-tag-${asWebhookRow(row).id}`"
            size="small"
            :type="
              resolveWebhookStatusMeta(asWebhookRow(row).status, asWebhookRow(row).skippedCount)
                .tagType
            "
            :effect="
              resolveWebhookStatusMeta(asWebhookRow(row).status, asWebhookRow(row).skippedCount)
                .effect
            "
            class="tabular-nums"
          >
            {{
              resolveWebhookStatusMeta(asWebhookRow(row).status, asWebhookRow(row).skippedCount)
                .label
            }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="hasSecondarySecret"
        label="副密钥宽限"
        min-width="180"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div v-if="asWebhookRow(row).hasSecondarySecret" class="flex items-center gap-1.5 whitespace-nowrap">
            <el-tag size="small" type="warning" effect="light" class="tabular-nums">
              {{ formatSecondaryGraceRemaining(asWebhookRow(row).secondarySecretExpireTime) }}
            </el-tag>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.ROTATE_SECRET"
              :data-testid="`open-webhook-revoke-secondary-btn-${asWebhookRow(row).id}`"
              type="danger"
              link
              size="small"
              class="shrink-0"
              @click="handleRevokeSecondary(asWebhookRow(row))"
            >
              吊销
            </el-button>
          </div>
          <span v-else class="text-xs text-ink-secondary">无</span>
        </template>
      </el-table-column>

      <el-table-column prop="lastDeliveryTime" label="最近投递" width="140">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asWebhookRow(row).lastDeliveryTime || '暂无投递' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="timeoutMs" label="超时 (ms)" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink">{{ asWebhookRow(row).timeoutMs }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asWebhookRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="206" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-open-platform-row-actions inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1"
          >
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
              :data-testid="`open-webhook-edit-btn-${asWebhookRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asWebhookRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
              :data-testid="`open-webhook-test-btn-${asWebhookRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="handleTestDelivery(asWebhookRow(row))"
            >
              测试
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.ROTATE_SECRET"
              :data-testid="`open-webhook-rotate-btn-${asWebhookRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="openRotateDialog(asWebhookRow(row))"
            >
              轮换
            </el-button>
            <el-button
              v-if="asWebhookRow(row).status === 'CIRCUIT_OPEN'"
              v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
              :data-testid="`open-webhook-reset-circuit-btn-${asWebhookRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="handleResetCircuit(asWebhookRow(row))"
            >
              重置熔断
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
              :data-testid="`open-webhook-toggle-btn-${asWebhookRow(row).id}`"
              type="info"
              link
              size="small"
              @click="handleToggleStatus(asWebhookRow(row))"
            >
              {{ asWebhookRow(row).status === 'DISABLED' ? '启用' : '停用' }}
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.WEBHOOK"
              :data-testid="`open-webhook-delete-btn-${asWebhookRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleDeleteWebhook(asWebhookRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <OpenWebhookFormDrawer
      v-model="formDrawerVisible"
      :mode="formMode"
      :webhook-id="activeWebhookId"
      :event-types="props.eventTypes"
      :event-types-loading="props.eventTypesLoading"
      :app-options="props.appOptions"
      @created="handleWebhookCreated"
      @saved="handleWebhookSaved"
    />

    <OpenWebhookTestDrawer
      v-model="testDrawerVisible"
      :webhook-name="testDrawerWebhookName"
      :loading="testDrawerLoading"
      :result="testDrawerResult"
      :error-message="testDrawerError"
    />

    <SecretRotateDialog
      v-model="rotateDialogVisible"
      target-label="Webhook 订阅"
      :target-name="rotateTarget?.webhookName ?? ''"
      :loading="rotateLoading"
      @confirm="handleConfirmRotate"
    />

    <OpenSecretOnceDialog
      v-model="secretOnceVisible"
      :payload="secretOncePayload"
      @cleared="handleSecretOnceCleared"
    />
  </div>
</template>

<style scoped>
.ext-open-platform-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
