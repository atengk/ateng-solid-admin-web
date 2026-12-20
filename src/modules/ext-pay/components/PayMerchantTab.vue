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
import { CopyDocument, Plus } from '@element-plus/icons-vue';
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
  deletePayMerchants,
  getPayMerchantPage,
  rotatePayMerchantNotifyToken,
  updatePayMerchantStatus,
  type PayMerchantPageItemVO,
  type PayMerchantPageQuery,
} from '../api/pay';
import {
  MERCHANT_STATUS_OPTIONS,
  PAY_CHANNEL_OPTIONS,
  PAY_PERMS,
  copyTextToClipboard,
  resolvePayChannelMeta,
  resolveVerifyModeLabel,
} from '../payHelper';
import PayMerchantFormDrawer from './PayMerchantFormDrawer.vue';

/**
 * 支付商户通道配置页签（Tab 1）：
 * 管理租户隔离的微信支付、支付宝与 MOCK 商户通道，提供只写/掩码抽屉、
 * 一键复制异步回调 URL、强二次确认轮换防伪令牌、启停热驱逐与有流水商户删除保护。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'PayMerchantTab' });

defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'merchants-changed'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-pay-merchants';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'externalMchId', 'remark'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<PayMerchantPageItemVO>>();
const statusUpdatingId = ref<string>('');

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeMerchantId = ref<string | undefined>(undefined);

const canManageMerchant = computed<boolean>(() =>
  authStore.hasPermission(PAY_PERMS.MERCHANT_MANAGE),
);

const pagination = usePagination<PayMerchantPageItemVO, PayMerchantPageQuery>(
  params => getPayMerchantPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      merchantName: undefined,
      merchantCode: undefined,
      channelType: undefined,
      status: undefined,
    },
  },
);

function asMerchantRow(row: unknown): PayMerchantPageItemVO {
  return row as PayMerchantPageItemVO;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeMerchantId.value = undefined;
  drawerVisible.value = true;
}

function openEditDrawer(row: PayMerchantPageItemVO): void {
  drawerMode.value = 'edit';
  activeMerchantId.value = row.id;
  drawerVisible.value = true;
}

async function handleDrawerSaved(): Promise<void> {
  emit('merchants-changed');
  await pagination.refresh();
}

async function handleCopyNotifyUrl(row: PayMerchantPageItemVO): Promise<void> {
  const ok = await copyTextToClipboard(row.notifyUrl);
  if (ok) {
    ElMessage.success(`已复制【${row.merchantName}】的完整回调 URL`);
  } else {
    ElMessage.warning('剪贴板不可用，请进入编辑抽屉手动复制回调 URL');
  }
}

async function handleToggleStatus(row: PayMerchantPageItemVO, nextEnabled: boolean): Promise<void> {
  if (!canManageMerchant.value || statusUpdatingId.value === row.id) {
    return;
  }
  const previousEnabled = row.enabled;
  if (previousEnabled === nextEnabled) {
    return;
  }
  row.enabled = nextEnabled;
  statusUpdatingId.value = row.id;
  try {
    await updatePayMerchantStatus(row.id, nextEnabled);
    ElMessage.success(
      nextEnabled
        ? `已启用支付商户【${row.merchantName}】`
        : `已停用支付商户【${row.merchantName}】（在途订单仍正常结算与退款）`,
    );
    emit('merchants-changed');
    await pagination.refresh();
  } catch (error) {
    row.enabled = previousEnabled;
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换商户状态失败，已恢复原状态'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleRotateToken(row: PayMerchantPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '轮换回调防伪令牌确认',
    message: `确认轮换商户【${row.merchantName}】（${row.merchantCode}）的回调令牌吗？旧回调地址将即时失效并驱逐路由缓存，请同步更新渠道商户后台回调配置。`,
    confirmButtonText: '确认轮换令牌',
    successMessage: `已轮换【${row.merchantName}】的回调令牌，请复制新回调 URL 并更新渠道后台`,
    errorFallback: '轮换回调令牌失败，请稍后重试',
    execute: async () => {
      await rotatePayMerchantNotifyToken(row.id);
    },
    onSuccess: async () => {
      emit('merchants-changed');
      await pagination.refresh();
    },
  });
}

async function handleDeleteMerchant(row: PayMerchantPageItemVO): Promise<void> {
  await runConfirmedAction({
    title: '删除支付商户确认',
    message: `确认删除支付商户【${row.merchantName}】（${row.merchantCode}）吗？若该商户已产生支付订单或退款记录，删除将被服务端拦截，请改用停用。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除支付商户【${row.merchantName}】`,
    errorFallback: '删除支付商户失败，请确认是否已存在历史交易',
    execute: () => deletePayMerchants(row.id),
    onSuccess: async () => {
      emit('merchants-changed');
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
      data-testid="pay-merchant-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无支付商户配置"
      search-empty-description="未检索到匹配的支付商户"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="true"
          :collapsed-rows="1"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="商户名称" prop="merchantName">
            <el-input
              v-model="pagination.query.merchantName"
              clearable
              placeholder="请输入商户名称关键字"
            />
          </el-form-item>

          <el-form-item label="商户编码" prop="merchantCode">
            <el-input
              v-model="pagination.query.merchantCode"
              clearable
              class="font-mono-data"
              placeholder="请输入商户编码关键字"
            />
          </el-form-item>

          <el-form-item label="支付渠道" prop="channelType">
            <el-select v-model="pagination.query.channelType" clearable placeholder="全部渠道">
              <el-option
                v-for="item in PAY_CHANNEL_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MERCHANT_STATUS_OPTIONS"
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
          v-permission="PAY_PERMS.MERCHANT_MANAGE"
          data-testid="pay-merchant-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增商户
        </el-button>
      </template>

      <el-table-column prop="id" label="商户 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asMerchantRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="merchantName" label="商户名称" min-width="134" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="truncate font-medium text-ink">{{ asMerchantRow(row).merchantName }}</span>
            <el-tag
              v-if="asMerchantRow(row).isDefault"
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

      <el-table-column prop="merchantCode" label="商户编码" min-width="124" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-regular">
            {{ asMerchantRow(row).merchantCode }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="channelType"
        label="支付渠道"
        width="124"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolvePayChannelMeta(asMerchantRow(row).channelType).tagType"
            :effect="resolvePayChannelMeta(asMerchantRow(row).channelType).effect"
          >
            {{ resolvePayChannelMeta(asMerchantRow(row).channelType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="appId" label="AppId / 商户号" min-width="130" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col leading-tight">
            <span class="font-mono-data text-xs text-ink">
              {{ asMerchantRow(row).appId || '--' }}
            </span>
            <span
              v-if="asMerchantRow(row).externalMchId"
              class="font-mono-data text-[11px] text-ink-muted"
            >
              {{ asMerchantRow(row).externalMchId }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="externalMchId" label="外部商户号" width="128" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asMerchantRow(row).externalMchId || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        prop="verifyMode"
        label="验签/证书模式"
        width="108"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag size="small" type="info" effect="plain">
            {{ resolveVerifyModeLabel(asMerchantRow(row).channelType, asMerchantRow(row).verifyMode) }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column
        prop="notifyUrl"
        label="异步回调地址"
        width="146"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div class="flex items-center gap-1">
            <el-tooltip :content="asMerchantRow(row).notifyUrl" placement="top">
              <span class="font-mono-data min-w-0 flex-1 truncate text-xs text-ink-secondary">
                {{ asMerchantRow(row).notifyTokenMasked || '已生成' }}
              </span>
            </el-tooltip>
            <el-button
              :data-testid="`pay-merchant-copy-notify-btn-${asMerchantRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="CopyDocument"
              :aria-label="`复制商户 ${asMerchantRow(row).merchantName} 完整回调地址`"
              @click="handleCopyNotifyUrl(asMerchantRow(row))"
            >
              复制
            </el-button>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="enabled"
        label="状态"
        width="86"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-switch
            :model-value="asMerchantRow(row).enabled"
            :aria-label="`切换商户 ${asMerchantRow(row).merchantName} 状态（${asMerchantRow(row).enabled ? '启用' : '停用'}）`"
            :loading="statusUpdatingId === asMerchantRow(row).id"
            :disabled="!canManageMerchant || statusUpdatingId === asMerchantRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asMerchantRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="144">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asMerchantRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="remark" label="备注" min-width="140" show-overflow-tooltip />

      <el-table-column
        v-if="canManageMerchant"
        label="操作"
        width="148"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-pay-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asMerchantRow(row))"
            >
              编辑
            </el-button>
            <el-button
              :data-testid="`pay-merchant-rotate-token-btn-${asMerchantRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="handleRotateToken(asMerchantRow(row))"
            >
              轮换
            </el-button>
            <el-button
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDeleteMerchant(asMerchantRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <PayMerchantFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :merchant-id="activeMerchantId"
      @saved="handleDrawerSaved"
    />
  </div>
</template>

<style scoped>
.ext-pay-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
