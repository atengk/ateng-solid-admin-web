<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { QUERY_FORM_LOADING_DELAY, useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteMemberClient,
  getMemberClientPage,
  probeMemberClient,
  setDefaultMemberClient,
  updateMemberClientStatus,
  type MemberClientPageQuery,
  type MemberClientVO,
  type MemberStatusValue,
} from '../../api/member';
import MemberClientFormDrawer from '../../components/MemberClientFormDrawer.vue';
import MemberClientQrCodeDialog from '../../components/MemberClientQrCodeDialog.vue';
import {
  CLIENT_DELETE_BOUND_ALERT,
  MEMBER_CLIENT_CHANNEL_OPTIONS,
  MEMBER_CLIENT_STATUS_OPTIONS,
  MEMBER_PERMS,
  isClientHasIdentitiesError,
  isWechatMpClientChannel,
  resolveClientChannelMeta,
} from '../../memberHelper';

/**
 * 后台 C 端终端应用配置管理页（ext/member/clients/index · 菜单 66200）：
 * 托管微信小程序、微信 App、Sign in with Apple 与原生 App 逻辑外壳四渠道客户端配置
 * （仅展示不可逆掩码），提供只写掩码抽屉、互斥设为默认、仅限微信小程序的连通性探活与
 * 实时 Blob 小程序码预览下载以及 127010 禁删防护。
 *
 * @author Ateng
 * @since 2026-12-24
 */
defineOptions({ name: 'ExtMemberClients' });

const STORAGE_KEY = 'ext:table:ext-member-clients';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'remark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('member') && authStore.hasPermission(MEMBER_PERMS.CLIENT_LIST),
);
const canCreateClient = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.CLIENT_CREATE),
);
const canUpdateClient = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.CLIENT_UPDATE),
);
const canDeleteClient = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.CLIENT_DELETE),
);
const canProbeClient = computed<boolean>(() => authStore.hasPermission(MEMBER_PERMS.CLIENT_PROBE));
const canQrCodeClient = computed<boolean>(() =>
  authStore.hasPermission(MEMBER_PERMS.CLIENT_QRCODE),
);
const hasAnyRowAction = computed<boolean>(
  () =>
    canUpdateClient.value ||
    canDeleteClient.value ||
    canProbeClient.value ||
    canQrCodeClient.value,
);

const tableRef = ref<AtengTableInstance<MemberClientVO>>();
const statusUpdatingId = ref<string>('');
const defaultUpdatingId = ref<string>('');
const probingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeClientId = ref<string | undefined>(undefined);

const qrDialogVisible = ref<boolean>(false);
const activeQrClient = ref<MemberClientVO | null>(null);

const pagination = usePagination<MemberClientVO, MemberClientPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MemberClientVO>([], 0));
    }
    return getMemberClientPage({
      ...rawParams,
      clientName: rawParams.clientName?.trim() || undefined,
      appId: rawParams.appId?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      clientName: undefined,
      appId: undefined,
      channelType: undefined,
      status: undefined,
    },
  },
);

let hasActivatedOnce = false;
onActivated(() => {
  if (!hasActivatedOnce) {
    hasActivatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void pagination.refresh();
  }
});

function asClientRow(row: unknown): MemberClientVO {
  return row as MemberClientVO;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeClientId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: MemberClientVO): void {
  drawerMode.value = 'edit';
  activeClientId.value = row.id;
  drawerVisible.value = true;
}

function openQrCodeDialog(row: MemberClientVO): void {
  if (!isWechatMpClientChannel(row.channelType)) {
    return;
  }
  activeQrClient.value = row;
  qrDialogVisible.value = true;
}

async function handleToggleStatus(row: MemberClientVO, nextEnabled: boolean): Promise<void> {
  if (!canUpdateClient.value || statusUpdatingId.value === row.id) {
    return;
  }
  const nextStatus: MemberStatusValue = nextEnabled ? 0 : 1;
  if (row.status === nextStatus) {
    return;
  }
  statusUpdatingId.value = row.id;
  try {
    await updateMemberClientStatus(row.id, nextStatus);
    row.status = nextStatus;
    ElMessage.success(
      nextStatus === 0
        ? `已启用终端应用【${row.clientName}】并广播热驱逐`
        : `已停用终端应用【${row.clientName}】并广播热驱逐`,
    );
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换终端应用状态失败，请稍后重试'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleSetDefault(row: MemberClientVO): Promise<void> {
  if (!canUpdateClient.value || defaultUpdatingId.value === row.id) {
    return;
  }
  defaultUpdatingId.value = row.id;
  try {
    await setDefaultMemberClient(row.id);
    ElMessage.success(`已将【${row.clientName}】设为同渠道默认应用`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '设置默认终端应用失败，请稍后重试'));
    }
  } finally {
    defaultUpdatingId.value = '';
  }
}

async function handleProbe(row: MemberClientVO): Promise<void> {
  if (
    !canProbeClient.value ||
    !isWechatMpClientChannel(row.channelType) ||
    probingId.value === row.id
  ) {
    return;
  }
  probingId.value = row.id;
  try {
    const res = await probeMemberClient(row.id);
    if (res.success) {
      ElMessage.success(`探活成功（${res.latencyMs}ms）：${res.message}`);
    } else {
      ElMessage.warning(`探活未通过（${res.latencyMs}ms）：${res.message}`);
    }
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '终端应用连通性探活失败'));
    }
  } finally {
    probingId.value = '';
  }
}

async function handleDelete(row: MemberClientVO): Promise<void> {
  if (!canDeleteClient.value) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认删除终端应用【${row.clientName}】（${row.appId}）吗？若该应用已绑定会员身份，系统将拒绝删除。`,
      '删除终端应用确认',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }

  try {
    await deleteMemberClient(row.id);
    ElMessage.success(`已删除终端应用【${row.clientName}】`);
    await pagination.refresh();
  } catch (error) {
    if (isClientHasIdentitiesError(error)) {
      await ElMessageBox.alert(CLIENT_DELETE_BOUND_ALERT, '禁止删除终端应用', {
        type: 'warning',
        confirmButtonText: '我知道了',
      });
      return;
    }
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除终端应用失败，请稍后重试'));
    }
  }
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-member-clients-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="member-clients-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无终端应用配置"
      search-empty-description="未检索到匹配的终端应用配置"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="应用名称" prop="clientName">
            <el-input
              v-model="pagination.query.clientName"
              clearable
              placeholder="模糊检索应用名称"
            />
          </el-form-item>

          <el-form-item label="AppID" prop="appId">
            <el-input
              v-model="pagination.query.appId"
              clearable
              class="font-mono-data"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="输入应用 AppID"
            />
          </el-form-item>

          <el-form-item label="渠道类型" prop="channelType">
            <el-select v-model="pagination.query.channelType" clearable placeholder="全部渠道">
              <el-option
                v-for="item in MEMBER_CLIENT_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MEMBER_CLIENT_STATUS_OPTIONS"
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
          v-if="canCreateClient"
          data-testid="member-client-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增终端应用
        </el-button>
      </template>

      <el-table-column prop="id" label="应用 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asClientRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="clientName" label="应用名称" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate font-medium text-ink">{{ asClientRow(row).clientName }}</span>
            <el-tag
              v-if="asClientRow(row).isDefault === 1"
              size="small"
              type="primary"
              effect="light"
              class="shrink-0"
            >
              默认
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="渠道类型"
        width="108"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveClientChannelMeta(asClientRow(row).channelType).tagType"
            :effect="resolveClientChannelMeta(asClientRow(row).channelType).effect"
          >
            {{ resolveClientChannelMeta(asClientRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="appId" label="AppID" width="148" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asClientRow(row).appId }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="secretMasked" label="密钥掩码" width="116" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asClientRow(row).secretMasked || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="platformShared"
        label="共享模式"
        width="96"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asClientRow(row).platformShared === 1 ? 'warning' : 'info'"
            effect="plain"
          >
            {{ asClientRow(row).platformShared === 1 ? '平台共享' : '租户独立' }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="84"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-switch
            :model-value="asClientRow(row).status === 0"
            :data-testid="`member-client-status-switch-${asClientRow(row).id}`"
            :aria-label="`切换终端应用 ${asClientRow(row).clientName} 状态（${asClientRow(row).status === 0 ? '启用' : '停用'}）`"
            :loading="statusUpdatingId === asClientRow(row).id"
            :disabled="!canUpdateClient || statusUpdatingId === asClientRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asClientRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="144">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asClientRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="hasAnyRowAction"
        label="操作"
        width="246"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-member-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canUpdateClient"
              :data-testid="`member-client-edit-btn-${asClientRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asClientRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canUpdateClient && asClientRow(row).isDefault !== 1"
              :data-testid="`member-client-default-btn-${asClientRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :loading="defaultUpdatingId === asClientRow(row).id"
              @click="handleSetDefault(asClientRow(row))"
            >
              设为默认
            </el-button>
            <el-button
              v-if="canProbeClient && isWechatMpClientChannel(asClientRow(row).channelType)"
              :data-testid="`member-client-probe-btn-${asClientRow(row).id}`"
              native-type="button"
              type="success"
              link
              size="small"
              :loading="probingId === asClientRow(row).id"
              @click="handleProbe(asClientRow(row))"
            >
              探活
            </el-button>
            <el-button
              v-if="canQrCodeClient && isWechatMpClientChannel(asClientRow(row).channelType)"
              :data-testid="`member-client-qrcode-btn-${asClientRow(row).id}`"
              native-type="button"
              type="info"
              link
              size="small"
              @click="openQrCodeDialog(asClientRow(row))"
            >
              小程序码
            </el-button>
            <el-button
              v-if="canDeleteClient"
              :data-testid="`member-client-delete-btn-${asClientRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asClientRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MemberClientFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :client-id="activeClientId"
      @saved="pagination.refresh"
    />

    <MemberClientQrCodeDialog v-model="qrDialogVisible" :client="activeQrClient" />
  </section>
</template>

<style scoped>
.ext-member-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
