<script setup lang="ts">
import { computed, ref } from 'vue';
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
import { CopyDocument, Plus, Refresh } from '@element-plus/icons-vue';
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
  deleteOpenApp,
  getOpenAppPage,
  revokeOpenAppSecondarySecret,
  rotateOpenAppSecret,
  updateOpenAppStatus,
  type GracePeriodHours,
  type OpenAppPageQuery,
  type OpenAppSecretCreatedVO,
  type OpenAppStatus,
  type OpenAppVO,
  type OpenPlatformScopeDefinition,
} from '../api/openPlatform';
import {
  APP_STATUS_OPTIONS,
  DEFAULT_RATE_LIMIT_PER_MINUTE,
  OPEN_PLATFORM_PERMS,
  copyPlainText,
  formatSecondaryGraceRemaining,
  resolveAppStatusMeta,
} from '../openPlatformHelper';
import OpenAppFormDrawer from './OpenAppFormDrawer.vue';
import OpenSecretOnceDialog, { type OneTimeSecretPayload } from './OpenSecretOnceDialog.vue';
import SecretRotateDialog from './SecretRotateDialog.vue';

/**
 * 开放平台入站应用管理页签（Tab 1）：
 * 支持分页检索、复制 AppKey、Scope 摘要、启停开关、双密钥平滑轮换、副密钥吊销及解绑提示删除。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'OpenAppTab' });

const props = defineProps<{
  /** 服务端注册的可用 Scope 目录。 */
  scopes: readonly OpenPlatformScopeDefinition[];
  /** Scope 目录加载状态。 */
  scopesLoading?: boolean;
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'apps-changed'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-open-platform-apps';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'expireTime', 'createTime'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<OpenAppVO>>();
const statusUpdatingId = ref<string>('');

const formDrawerVisible = ref<boolean>(false);
const formMode = ref<'create' | 'edit'>('create');
const activeAppId = ref<string | undefined>(undefined);

const rotateDialogVisible = ref<boolean>(false);
const rotateTarget = ref<OpenAppVO | null>(null);
const rotateLoading = ref<boolean>(false);

const secretOnceVisible = ref<boolean>(false);
const secretOncePayload = ref<OneTimeSecretPayload | null>(null);

const canUpdate = computed<boolean>(() => authStore.hasPermission(OPEN_PLATFORM_PERMS.UPDATE));
const hasRowActions = computed<boolean>(() =>
  authStore.hasPermission([
    OPEN_PLATFORM_PERMS.UPDATE,
    OPEN_PLATFORM_PERMS.ROTATE_SECRET,
    OPEN_PLATFORM_PERMS.DELETE,
  ]),
);

const pagination = usePagination<OpenAppVO, OpenAppPageQuery>(
  params => getOpenAppPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      appName: undefined,
      appKey: undefined,
      status: undefined,
    },
  },
);

function asAppRow(row: unknown): OpenAppVO {
  return row as OpenAppVO;
}

function openCreateDrawer(): void {
  formMode.value = 'create';
  activeAppId.value = undefined;
  formDrawerVisible.value = true;
}

function openEditDrawer(row: OpenAppVO): void {
  formMode.value = 'edit';
  activeAppId.value = row.id;
  formDrawerVisible.value = true;
}

function openRotateDialog(row: OpenAppVO): void {
  rotateTarget.value = row;
  rotateDialogVisible.value = true;
}

function showOneTimeSecret(
  action: 'create' | 'rotate',
  created: OpenAppSecretCreatedVO,
): void {
  secretOncePayload.value = {
    kind: 'app',
    action,
    targetName: created.appName,
    appKey: created.appKey,
    secret: created.appSecret,
    secondarySecretExpireTime: created.secondarySecretExpireTime,
  };
  secretOnceVisible.value = true;
}

function handleSecretOnceCleared(): void {
  secretOncePayload.value = null;
}

async function handleAppCreated(created: OpenAppSecretCreatedVO): Promise<void> {
  showOneTimeSecret('create', created);
  emit('apps-changed');
  await pagination.refresh();
}

async function handleAppSaved(): Promise<void> {
  emit('apps-changed');
  await pagination.refresh();
}

async function handleConfirmRotate(gracePeriodHours: GracePeriodHours): Promise<void> {
  if (!rotateTarget.value || rotateLoading.value) {
    return;
  }
  rotateLoading.value = true;
  try {
    const rotated = await rotateOpenAppSecret(rotateTarget.value.id, { gracePeriodHours });
    rotateDialogVisible.value = false;
    showOneTimeSecret('rotate', rotated);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '轮换开放应用密钥失败，请稍后重试'));
    }
  } finally {
    rotateLoading.value = false;
  }
}

async function handleRevokeSecondary(row: OpenAppVO): Promise<void> {
  await runConfirmedAction({
    title: '吊销宽限副密钥确认',
    message: `确认立即吊销开放应用【${row.appName}】当前宽限期内的副密钥吗？吊销后仍在使用旧密钥的客户端请求将立即被拒绝。`,
    confirmButtonText: '确认立即吊销',
    successMessage: `已吊销开放应用【${row.appName}】的副密钥`,
    errorFallback: '吊销副密钥失败，请稍后重试',
    execute: () => revokeOpenAppSecondarySecret(row.id),
    onSuccess: async () => {
      await pagination.refresh();
    },
  });
}

async function handleToggleStatus(row: OpenAppVO, checked: boolean): Promise<void> {
  if (!canUpdate.value || statusUpdatingId.value === row.id) {
    return;
  }
  const previousStatus: OpenAppStatus = row.status;
  const nextStatus: OpenAppStatus = checked ? 0 : 1;
  if (previousStatus === nextStatus) {
    return;
  }
  row.status = nextStatus;
  statusUpdatingId.value = row.id;
  try {
    await updateOpenAppStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 0 ? `已启用开放应用【${row.appName}】` : `已停用开放应用【${row.appName}】`,
    );
    await pagination.refresh();
  } catch (error) {
    row.status = previousStatus;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换应用状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteApp(row: OpenAppVO): Promise<void> {
  await runConfirmedAction({
    title: '删除开放应用确认',
    message: `确认删除开放应用【${row.appName}】吗？删除后该应用凭据立即失效；若有关联的出站 Webhook 订阅，系统将自动解除应用绑定（转为独立订阅）且不会中断回调投递。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除开放应用【${row.appName}】`,
    errorFallback: '删除开放应用失败，请稍后重试',
    execute: () => deleteOpenApp(row.id),
    onSuccess: async () => {
      emit('apps-changed');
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
      data-testid="open-app-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无开放平台入站应用"
      search-empty-description="未检索到匹配的开放应用"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="应用名称" prop="appName">
            <el-input
              v-model="pagination.query.appName"
              data-testid="open-app-query-name"
              clearable
              placeholder="请输入应用名称关键字"
            />
          </el-form-item>

          <el-form-item label="AppKey" prop="appKey">
            <el-input
              v-model="pagination.query.appKey"
              data-testid="open-app-query-key"
              clearable
              class="font-mono-data"
              placeholder="请输入 AppKey 关键字"
            />
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select
              v-model="pagination.query.status"
              data-testid="open-app-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in APP_STATUS_OPTIONS"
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
          v-permission="OPEN_PLATFORM_PERMS.CREATE"
          data-testid="open-app-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建应用
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="应用 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asAppRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="appName" label="应用名称" min-width="116" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asAppRow(row).appName }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="appKey" label="AppKey" width="236" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1">
            <span class="truncate font-mono-data text-xs text-ink">{{ asAppRow(row).appKey }}</span>
            <el-button
              type="primary"
              link
              size="small"
              aria-label="复制 AppKey"
              :icon="CopyDocument"
              @click="copyPlainText(asAppRow(row).appKey, '已复制 AppKey')"
            />
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="scopes" label="授权 Scope" min-width="132" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tooltip
            v-if="asAppRow(row).scopes.length > 0"
            :content="asAppRow(row).scopes.join('、')"
            placement="top"
          >
            <div class="inline-flex items-center gap-1">
              <el-tag size="small" type="primary" effect="plain" class="font-mono-data">
                {{ asAppRow(row).scopes[0] }}
              </el-tag>
              <el-tag
                v-if="asAppRow(row).scopes.length > 1"
                size="small"
                type="info"
                effect="light"
                class="tabular-nums"
              >
                +{{ asAppRow(row).scopes.length - 1 }}
              </el-tag>
            </div>
          </el-tooltip>
          <span v-else class="text-xs text-ink-secondary">未授权</span>
        </template>
      </el-table-column>

      <el-table-column prop="rateLimitPerMinute" label="每分钟限流" width="96" align="right">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink">
            {{
              asAppRow(row).rateLimitPerMinute != null
                ? `${asAppRow(row).rateLimitPerMinute} 次/分`
                : `默认 (${DEFAULT_RATE_LIMIT_PER_MINUTE})`
            }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="hasSecondarySecret"
        label="副密钥宽限"
        min-width="184"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div v-if="asAppRow(row).hasSecondarySecret" class="flex items-center gap-1.5 whitespace-nowrap">
            <el-tooltip
              :content="
                asAppRow(row).secondarySecretExpireTime
                  ? `截止时间：${asAppRow(row).secondarySecretExpireTime}`
                  : '副密钥宽限有效中'
              "
              placement="top"
            >
              <el-tag size="small" type="warning" effect="light" class="tabular-nums">
                {{ formatSecondaryGraceRemaining(asAppRow(row).secondarySecretExpireTime) }}
              </el-tag>
            </el-tooltip>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.ROTATE_SECRET"
              :data-testid="`open-app-revoke-secondary-btn-${asAppRow(row).id}`"
              type="danger"
              link
              size="small"
              class="shrink-0"
              @click="handleRevokeSecondary(asAppRow(row))"
            >
              吊销
            </el-button>
          </div>
          <span v-else class="text-xs text-ink-secondary">无</span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="92" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-switch
            :model-value="asAppRow(row).status === 0"
            :aria-label="`切换应用 ${asAppRow(row).appName} 状态（${resolveAppStatusMeta(asAppRow(row).status).label}）`"
            :loading="statusUpdatingId === asAppRow(row).id"
            :disabled="!canUpdate || statusUpdatingId === asAppRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asAppRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="lastCallTime" label="最近调用时间" width="142">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asAppRow(row).lastCallTime || '暂无调用' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="expireTime" label="授权过期时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asAppRow(row).expireTime || '长期有效' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asAppRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column v-if="hasRowActions" label="操作" width="142" fixed="right" align="center">
        <template #default="{ row }">
          <div
            class="ext-open-platform-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.UPDATE"
              :data-testid="`open-app-edit-btn-${asAppRow(row).id}`"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asAppRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.ROTATE_SECRET"
              :data-testid="`open-app-rotate-btn-${asAppRow(row).id}`"
              type="warning"
              link
              size="small"
              @click="openRotateDialog(asAppRow(row))"
            >
              轮换
            </el-button>
            <el-button
              v-permission="OPEN_PLATFORM_PERMS.DELETE"
              :data-testid="`open-app-delete-btn-${asAppRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleDeleteApp(asAppRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <OpenAppFormDrawer
      v-model="formDrawerVisible"
      :mode="formMode"
      :app-id="activeAppId"
      :scopes="props.scopes"
      :scopes-loading="props.scopesLoading"
      @created="handleAppCreated"
      @saved="handleAppSaved"
    />

    <SecretRotateDialog
      v-model="rotateDialogVisible"
      target-label="开放应用"
      :target-name="rotateTarget?.appName ?? ''"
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
