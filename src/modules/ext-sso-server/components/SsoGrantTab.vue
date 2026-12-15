<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElButton, ElFormItem, ElInput, ElTableColumn, ElTag } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
  type TableAutoHeightMode,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_FORM_LOADING_DELAY,
  QUERY_COLS_TWO_ITEMS,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  getSsoGrantPage,
  revokeSsoGrant,
  type SsoGrantPageQuery,
  type SsoGrantVO,
} from '../api/sso-server';
import { SSO_SERVER_PERMS } from '../ssoServerHelper';

/**
 * 统一身份源用户授权同意记录管理页签（Tab 2）：
 * 按租户分页检索 `ext_sso_user_consent` 授权台账，支持管理员强制撤销并级联吊销活跃令牌家族。
 *
 * @author Ateng
 * @since 2026-12-15
 */
defineOptions({ name: 'SsoGrantTab' });

const props = defineProps<{
  /** 表格满高开关（跟随父级断点）。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-sso-server-grants';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'tenantId'] as const;

const authStore = useAuthStore();
const tableRef = ref<AtengTableInstance<SsoGrantVO>>();
const canRevoke = computed<boolean>(() =>
  authStore.hasPermission(SSO_SERVER_PERMS.REVOKE_GRANT),
);

const pagination = usePagination<SsoGrantVO, SsoGrantPageQuery>(
  params => getSsoGrantPage(params),
  {
    defaultSize: 10,
    defaultParams: {
      clientId: undefined,
      userId: undefined,
    },
  },
);

function asGrantRow(row: unknown): SsoGrantVO {
  return row as SsoGrantVO;
}

async function handleForceRevoke(row: SsoGrantVO): Promise<void> {
  const clientLabel = row.clientName?.trim() || row.clientId;
  await runConfirmedAction({
    title: '强制撤销用户授权确认',
    message: `确认强制撤销用户 ${row.userId} 对应用【${clientLabel}】的授权记录吗？撤销后将立即级联吊销该用户在该应用的全部活跃令牌与刷新令牌家族。`,
    confirmButtonText: '确认强制撤销',
    successMessage: `已强制撤销用户 ${row.userId} 的应用授权`,
    errorFallback: '撤销授权记录失败，请稍后重试',
    execute: () => revokeSsoGrant(row.id),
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
      data-testid="sso-grant-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="props.tableAutoHeight"
      :auto-height-mode="props.tableAutoHeightMode"
      empty-description="暂无用户授权同意记录"
      search-empty-description="未检索到匹配的授权记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_TWO_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="Client ID" prop="clientId">
            <el-input
              v-model="pagination.query.clientId"
              data-testid="sso-grant-query-client-id"
              clearable
              class="font-mono-data"
              placeholder="精确或关键字 clientId"
            />
          </el-form-item>

          <el-form-item label="用户 ID" prop="userId">
            <el-input
              v-model="pagination.query.userId"
              data-testid="sso-grant-query-user-id"
              clearable
              class="font-mono-data"
              placeholder="请输入用户雪花主键 ID"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <el-button :icon="Refresh" @click="pagination.refresh">刷新</el-button>
      </template>

      <el-table-column prop="id" label="记录 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asGrantRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="tenantId" label="租户 ID" width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-ink-secondary">{{ asGrantRow(row).tenantId }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="userId" label="授权用户 ID" width="190" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink">{{ asGrantRow(row).userId }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="clientName" label="目标应用" min-width="220" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex flex-col gap-0.5">
            <span class="truncate font-medium text-ink">
              {{ asGrantRow(row).clientName || asGrantRow(row).clientId }}
            </span>
            <code class="font-mono-data truncate text-xs text-ink-secondary">
              {{ asGrantRow(row).clientId }}
            </code>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="grantedScopes" label="已授权 Scope" min-width="220" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex flex-wrap gap-1">
            <el-tag
              v-for="scope in asGrantRow(row).grantedScopes"
              :key="scope"
              size="small"
              type="primary"
              effect="plain"
              class="font-mono-data"
            >
              {{ scope }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="grantedTime" label="最近授权时间" width="172">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asGrantRow(row).grantedTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column v-if="canRevoke" label="操作" width="112" fixed="right" align="center">
        <template #default="{ row }">
          <el-button
            v-permission="SSO_SERVER_PERMS.REVOKE_GRANT"
            :data-testid="`sso-grant-revoke-btn-${asGrantRow(row).id}`"
            type="danger"
            link
            size="small"
            @click="handleForceRevoke(asGrantRow(row))"
          >
            强制撤销
          </el-button>
        </template>
      </el-table-column>
    </AtengTable>
  </div>
</template>

<style scoped></style>
