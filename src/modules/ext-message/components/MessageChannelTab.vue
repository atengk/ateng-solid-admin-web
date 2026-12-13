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
import { Connection, Plus, Refresh } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { QUERY_FORM_LOADING_DELAY } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteMessageChannel,
  getMessageChannelPage,
  updateMessageChannelStatus,
  type MessageBinaryFlag,
  type MessageChannelPageItemVO,
  type MessageChannelPageQuery,
} from '../api/message';
import {
  CHANNEL_TYPE_OPTIONS,
  ENABLE_STATUS_OPTIONS,
  MESSAGE_PERMS,
  resolveChannelTypeMeta,
  resolveEnableStatusMeta,
  summarizeChannelSecretStatus,
} from '../messageHelper';
import MessageChannelFormDrawer from './MessageChannelFormDrawer.vue';

/**
 * 消息渠道配置管理页签（Tab 1）：
 * 展示五类触达渠道、不可变编码、默认与平台共享兜底标记、脱敏凭据配置状态，
 * 支持分通道动态新建/编辑、启停集群驱逐、连通性试发与模板绑定引用保护删除。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageChannelTab' });

defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'channels-changed'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-message-channels';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'providerCode', 'remark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<MessageChannelPageItemVO>>();
const statusUpdatingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeChannelId = ref<string | undefined>(undefined);

const canManageChannel = computed<boolean>(() =>
  authStore.hasPermission(MESSAGE_PERMS.CHANNEL),
);

const pagination = usePagination<MessageChannelPageItemVO, MessageChannelPageQuery>(
  params => getMessageChannelPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      channelName: undefined,
      channelCode: undefined,
      channelType: undefined,
      status: undefined,
    },
  },
);

function asChannelRow(row: unknown): MessageChannelPageItemVO {
  return row as MessageChannelPageItemVO;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeChannelId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: MessageChannelPageItemVO): void {
  drawerMode.value = 'edit';
  activeChannelId.value = row.id;
  drawerVisible.value = true;
}

async function handleDrawerSaved(): Promise<void> {
  emit('channels-changed');
  await pagination.refresh();
}

async function handleToggleStatus(
  row: MessageChannelPageItemVO,
  checked: boolean,
): Promise<void> {
  if (!canManageChannel.value || statusUpdatingId.value === row.id) {
    return;
  }
  const previousStatus: MessageBinaryFlag = row.status;
  const nextStatus: MessageBinaryFlag = checked ? 0 : 1;
  if (previousStatus === nextStatus) {
    return;
  }
  row.status = nextStatus;
  statusUpdatingId.value = row.id;
  try {
    await updateMessageChannelStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 0
        ? `已启用消息渠道【${row.channelName}】`
        : `已停用消息渠道【${row.channelName}】`,
    );
    emit('channels-changed');
    await pagination.refresh();
  } catch (error) {
    row.status = previousStatus;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换渠道状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteChannel(row: MessageChannelPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除消息渠道确认',
    message: `确认删除消息渠道【${row.channelName}】（${row.channelCode}）吗？若当前仍有消息模板绑定该渠道，删除将被服务端拦截阻断。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除消息渠道【${row.channelName}】`,
    errorFallback: '删除消息渠道失败，请确认是否仍被模板绑定',
    execute: () => deleteMessageChannel(row.id),
    onSuccess: async () => {
      emit('channels-changed');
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
      data-testid="message-channel-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无消息触达渠道配置"
      search-empty-description="未检索到匹配的消息渠道"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="渠道名称" prop="channelName">
            <el-input
              v-model="pagination.query.channelName"
              clearable
              placeholder="请输入渠道名称关键字"
            />
          </el-form-item>

          <el-form-item label="渠道编码" prop="channelCode">
            <el-input
              v-model="pagination.query.channelCode"
              clearable
              class="font-mono-data"
              placeholder="请输入渠道编码关键字"
            />
          </el-form-item>

          <el-form-item label="通道类型" prop="channelType">
            <el-select
              v-model="pagination.query.channelType"
              clearable
              placeholder="全部通道"
            >
              <el-option
                v-for="item in CHANNEL_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in ENABLE_STATUS_OPTIONS"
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
          v-permission="MESSAGE_PERMS.CHANNEL"
          data-testid="message-channel-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建渠道
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="渠道 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asChannelRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="channelName" label="渠道名称" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asChannelRow(row).channelName }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="channelCode" label="渠道编码" min-width="136" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-regular">
            {{ asChannelRow(row).channelCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="通道类型"
        width="106"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveChannelTypeMeta(asChannelRow(row).channelType).tagType"
            :effect="resolveChannelTypeMeta(asChannelRow(row).channelType).effect"
          >
            {{ resolveChannelTypeMeta(asChannelRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="providerCode" label="驱动/厂商" width="100" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asChannelRow(row).providerCode || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="secretStatus"
        label="凭据状态"
        min-width="180"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tooltip
            :content="
              summarizeChannelSecretStatus(
                asChannelRow(row).channelType,
                asChannelRow(row).secretStatus,
              ).join(' · ')
            "
            placement="top"
          >
            <div class="flex flex-wrap items-center gap-1">
              <el-tag
                v-for="summary in summarizeChannelSecretStatus(
                  asChannelRow(row).channelType,
                  asChannelRow(row).secretStatus,
                )"
                :key="summary"
                size="small"
                :type="summary.includes('未配置') ? 'warning' : 'info'"
                effect="plain"
                class="font-mono-data max-w-[168px] truncate"
              >
                {{ summary }}
              </el-tag>
            </div>
          </el-tooltip>
        </template>
      </el-table-column>

      <el-table-column prop="flags" label="属性标记" width="132" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1 whitespace-nowrap">
            <el-tag
              v-if="asChannelRow(row).isDefault === 1"
              size="small"
              type="primary"
              effect="light"
            >
              默认
            </el-tag>
            <el-tag
              v-if="asChannelRow(row).platformShared === 1"
              size="small"
              type="success"
              effect="plain"
            >
              平台共享
            </el-tag>
            <span
              v-if="asChannelRow(row).isDefault !== 1 && asChannelRow(row).platformShared !== 1"
              class="text-xs text-ink-secondary"
            >
              常规
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="status"
        label="状态"
        width="88"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-switch
            :model-value="asChannelRow(row).status === 0"
            :aria-label="`切换渠道 ${asChannelRow(row).channelName} 状态（${resolveEnableStatusMeta(asChannelRow(row).status).label}）`"
            :loading="statusUpdatingId === asChannelRow(row).id"
            :disabled="!canManageChannel || statusUpdatingId === asChannelRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asChannelRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="150">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asChannelRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="canManageChannel"
        label="操作"
        width="168"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-message-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asChannelRow(row))"
            >
              编辑
            </el-button>
            <el-button
              type="primary"
              link
              size="small"
              :icon="Connection"
              @click="openEditDrawer(asChannelRow(row))"
            >
              测试
            </el-button>
            <el-button
              :data-testid="`message-channel-delete-btn-${asChannelRow(row).id}`"
              type="danger"
              link
              size="small"
              @click="handleDeleteChannel(asChannelRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MessageChannelFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :channel-id="activeChannelId"
      @saved="handleDrawerSaved"
    />
  </div>
</template>

<style scoped>
.ext-message-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
