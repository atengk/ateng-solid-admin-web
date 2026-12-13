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
} from 'element-plus';
import { Plus, Promotion, Refresh } from '@element-plus/icons-vue';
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
  deleteMessageTemplate,
  getMessageTemplatePage,
  updateMessageTemplateStatus,
  type MessageBinaryFlag,
  type MessageChannelOptionVO,
  type MessageTemplatePageItemVO,
  type MessageTemplatePageQuery,
} from '../api/message';
import {
  CHANNEL_TYPE_OPTIONS,
  ENABLE_STATUS_OPTIONS,
  MESSAGE_PERMS,
  resolveChannelTypeMeta,
  resolveContentTypeMeta,
  resolveEnableStatusMeta,
} from '../messageHelper';
import MessageTemplateFormDrawer from './MessageTemplateFormDrawer.vue';

/**
 * 消息模板中心管理页签（Tab 2）：
 * 展示模板编码、适用通道、正文体裁、绑定默认渠道、允许 @all 与平台共享标识，
 * 支持联动新建/编辑（含 U29 编辑器与权威预览）、启停、发起发送及逻辑删除。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'MessageTemplateTab' });

const props = defineProps<{
  /** 当前租户启用态渠道选项（供关联渠道名映射与表单选择）。 */
  channelOptions: readonly MessageChannelOptionVO[];
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'templates-changed'): void;
  (e: 'open-send', templateId: string): void;
}>();

const STORAGE_KEY = 'ext:table:ext-message-templates';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'providerTemplateId', 'remark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<MessageTemplatePageItemVO>>();
const statusUpdatingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeTemplateId = ref<string | undefined>(undefined);

const canManageTemplate = computed<boolean>(() =>
  authStore.hasPermission(MESSAGE_PERMS.TEMPLATE),
);
const canSend = computed<boolean>(() => authStore.hasPermission(MESSAGE_PERMS.SEND));
const hasRowActions = computed<boolean>(
  () => canManageTemplate.value || canSend.value,
);

const channelNameMap = computed<Map<string, string>>(() => {
  const map = new Map<string, string>();
  for (const item of props.channelOptions) {
    map.set(item.id, `${item.channelName} (${item.channelCode})`);
  }
  return map;
});

const pagination = usePagination<MessageTemplatePageItemVO, MessageTemplatePageQuery>(
  params => getMessageTemplatePage(params),
  {
    defaultSize: 10,
    defaultParams: {
      templateName: undefined,
      templateCode: undefined,
      channelType: undefined,
      status: undefined,
    },
  },
);

function asTemplateRow(row: unknown): MessageTemplatePageItemVO {
  return row as MessageTemplatePageItemVO;
}

function resolveBoundChannelLabel(channelId?: string | null): string {
  if (!channelId) {
    return '按默认路由';
  }
  return channelNameMap.value.get(channelId) ?? `渠道#${channelId}`;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeTemplateId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: MessageTemplatePageItemVO): void {
  drawerMode.value = 'edit';
  activeTemplateId.value = row.id;
  drawerVisible.value = true;
}

async function handleDrawerSaved(): Promise<void> {
  emit('templates-changed');
  await pagination.refresh();
}

async function handleToggleStatus(
  row: MessageTemplatePageItemVO,
  checked: boolean,
): Promise<void> {
  if (!canManageTemplate.value || statusUpdatingId.value === row.id) {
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
    await updateMessageTemplateStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 0
        ? `已启用消息模板【${row.templateName}】`
        : `已停用消息模板【${row.templateName}】`,
    );
    emit('templates-changed');
    await pagination.refresh();
  } catch (error) {
    row.status = previousStatus;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换模板状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDeleteTemplate(row: MessageTemplatePageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除消息模板确认',
    message: `确认删除消息模板【${row.templateName}】（${row.templateCode}）吗？删除后不会影响历史发送台账的审计记录。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除消息模板【${row.templateName}】`,
    errorFallback: '删除消息模板失败，请稍后重试',
    execute: () => deleteMessageTemplate(row.id),
    onSuccess: async () => {
      emit('templates-changed');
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
      data-testid="message-template-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无消息模板配置"
      search-empty-description="未检索到匹配的消息模板"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="模板名称" prop="templateName">
            <el-input
              v-model="pagination.query.templateName"
              clearable
              placeholder="请输入模板名称关键字"
            />
          </el-form-item>

          <el-form-item label="模板编码" prop="templateCode">
            <el-input
              v-model="pagination.query.templateCode"
              clearable
              class="font-mono-data"
              placeholder="请输入模板编码关键字"
            />
          </el-form-item>

          <el-form-item label="适用通道" prop="channelType">
            <el-select v-model="pagination.query.channelType" clearable placeholder="全部通道">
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
          v-permission="MESSAGE_PERMS.TEMPLATE"
          data-testid="message-template-create-btn"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新建模板
        </el-button>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="模板 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asTemplateRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="templateName" label="模板名称" min-width="144" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asTemplateRow(row).templateName }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="templateCode" label="模板编码" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-regular">
            {{ asTemplateRow(row).templateCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="适用通道"
        width="112"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveChannelTypeMeta(asTemplateRow(row).channelType).tagType"
            :effect="resolveChannelTypeMeta(asTemplateRow(row).channelType).effect"
          >
            {{ resolveChannelTypeMeta(asTemplateRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="contentType"
        label="正文体裁"
        width="104"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveContentTypeMeta(asTemplateRow(row).contentType).tagType"
            :effect="resolveContentTypeMeta(asTemplateRow(row).contentType).effect"
          >
            {{ resolveContentTypeMeta(asTemplateRow(row).contentType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="channelId" label="绑定默认渠道" min-width="126" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ resolveBoundChannelLabel(asTemplateRow(row).channelId) }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="providerTemplateId"
        label="厂商模板 ID"
        width="140"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asTemplateRow(row).providerTemplateId || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="flags" label="扩展属性" width="96" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1 whitespace-nowrap">
            <el-tag
              v-if="asTemplateRow(row).platformShared === 1"
              size="small"
              type="success"
              effect="plain"
            >
              共享
            </el-tag>
            <el-tag
              v-if="asTemplateRow(row).allowMentionAll === 1"
              size="small"
              type="warning"
              effect="light"
            >
              @全员
            </el-tag>
            <span
              v-if="
                asTemplateRow(row).platformShared !== 1 && asTemplateRow(row).allowMentionAll !== 1
              "
              class="text-xs text-ink-secondary"
            >
              标准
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
            :model-value="asTemplateRow(row).status === 0"
            :aria-label="`切换模板 ${asTemplateRow(row).templateName} 状态（${resolveEnableStatusMeta(asTemplateRow(row).status).label}）`"
            :loading="statusUpdatingId === asTemplateRow(row).id"
            :disabled="!canManageTemplate || statusUpdatingId === asTemplateRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asTemplateRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="148">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asTemplateRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="164"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-message-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-permission="MESSAGE_PERMS.TEMPLATE"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asTemplateRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-permission="MESSAGE_PERMS.SEND"
              :data-testid="`message-template-send-btn-${asTemplateRow(row).id}`"
              type="success"
              link
              size="small"
              :icon="Promotion"
              :disabled="asTemplateRow(row).status === 1"
              @click="emit('open-send', asTemplateRow(row).id)"
            >
              发送
            </el-button>
            <el-button
              v-permission="MESSAGE_PERMS.TEMPLATE"
              type="danger"
              link
              size="small"
              @click="handleDeleteTemplate(asTemplateRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MessageTemplateFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :template-id="activeTemplateId"
      :channel-options="props.channelOptions"
      @saved="handleDrawerSaved"
    />
  </div>
</template>

<style scoped>
.ext-message-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
