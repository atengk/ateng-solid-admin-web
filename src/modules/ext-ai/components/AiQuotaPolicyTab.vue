<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElButton, ElMessage, ElTableColumn, ElTag } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { AtengTable, type TableAutoHeightMode } from '@atengk/element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError } from '@/utils/http';
import { AI_PERMS, formatQuotaLimit, resolveAiErrorMessage } from '../aiHelper';
import { deleteAiQuotaPolicy, getAiQuotaPolicies, type AiQuotaPolicyVO } from '../api/ai';
import AiQuotaPolicyDrawer from './AiQuotaPolicyDrawer.vue';

/**
 * 双层硬配额策略列表页签（Tab A）：
 * 展示租户默认上限与指定用户覆写策略，明确标识留空不限 / 0 禁止 / 正整数硬上限。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'AiQuotaPolicyTab' });

const props = defineProps<{
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const STORAGE_KEY = 'ext:table:ext-ai-quotas';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'remark', 'updateTime'] as const;

const authStore = useAuthStore();
const canManage = computed<boolean>(() => authStore.hasPermission(AI_PERMS.QUOTA_MANAGE));

const loading = ref<boolean>(false);
const policies = ref<AiQuotaPolicyVO[]>([]);
const drawerVisible = ref<boolean>(false);
const targetPolicy = ref<AiQuotaPolicyVO | null>(null);

function asRow(row: unknown): AiQuotaPolicyVO {
  return row as AiQuotaPolicyVO;
}

async function loadPolicies(): Promise<void> {
  loading.value = true;
  try {
    policies.value = await getAiQuotaPolicies();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载配额策略失败'));
    }
  } finally {
    loading.value = false;
  }
}

function openCreate(): void {
  targetPolicy.value = null;
  drawerVisible.value = true;
}

function openEdit(row: AiQuotaPolicyVO): void {
  targetPolicy.value = row;
  drawerVisible.value = true;
}

async function handleDelete(row: AiQuotaPolicyVO): Promise<void> {
  await runConfirmedAction({
    title: '删除配额策略',
    message:
      row.scopeType === 'USER_OVERRIDE'
        ? `确认物理删除用户「${row.targetUserId}」的覆写策略并恢复租户默认基线吗？`
        : '确认删除该租户默认配额策略吗？删除后将按不限额兜底。',
    confirmButtonText: '确认删除',
    successMessage: '已删除配额策略',
    errorFallback: '删除配额策略失败',
    execute: () => deleteAiQuotaPolicy(row.id),
    onSuccess: loadPolicies,
  });
}

onMounted(() => {
  void loadPolicies();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      data-testid="ai-quota-policy-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :data="policies"
      :loading="loading"
      :show-pagination="false"
      :auto-height="props.tableAutoHeight"
      :auto-height-mode="props.tableAutoHeightMode"
    >
      <template #toolbar-left>
        <div class="flex flex-wrap items-center gap-2">
          <el-button
            v-if="canManage"
            data-testid="ai-quota-add-btn"
            type="primary"
            :icon="Plus"
            @click="openCreate"
          >
            新增 / 覆写策略
          </el-button>
          <span class="text-xs text-ink-secondary">
            留空 = 不限 · 0 = 显式禁止 · 正整数 = 硬上限
          </span>
        </div>
      </template>

      <el-table-column prop="id" label="ID" width="180" show-overflow-tooltip />
      <el-table-column label="作用域" width="124" align="center" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="asRow(row).scopeType === 'TENANT_DEFAULT' ? 'primary' : 'warning'"
          >
            {{ asRow(row).scopeType === 'TENANT_DEFAULT' ? '租户默认' : '用户覆写' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="目标用户" min-width="148" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="tabular-nums text-xs">
            {{ asRow(row).scopeType === 'USER_OVERRIDE' ? asRow(row).targetUserId : '全员默认' }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="模型范围" min-width="176" show-overflow-tooltip>
        <template #default="{ row }">
          {{ asRow(row).modelId === '0' ? '全部模型' : asRow(row).modelName || asRow(row).modelId }}
        </template>
      </el-table-column>
      <el-table-column label="日请求上限" width="116" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatQuotaLimit(asRow(row).dailyRequestLimit) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="日 Token 上限" width="128" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatQuotaLimit(asRow(row).dailyTokenLimit) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="月请求上限" width="116" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatQuotaLimit(asRow(row).monthlyRequestLimit) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="月 Token 上限" width="128" align="right">
        <template #default="{ row }">
          <span class="tabular-nums">{{ formatQuotaLimit(asRow(row).monthlyTokenLimit) }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="remark" label="备注" min-width="160" show-overflow-tooltip />
      <el-table-column prop="updateTime" label="更新时间" width="168" />
      <el-table-column label="操作" width="136" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-ai-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canManage"
              link
              type="primary"
              size="small"
              @click="openEdit(asRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManage"
              link
              type="danger"
              size="small"
              @click="handleDelete(asRow(row))"
            >
              {{ asRow(row).scopeType === 'USER_OVERRIDE' ? '还原默认' : '删除' }}
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <AiQuotaPolicyDrawer
      v-model="drawerVisible"
      :target-policy="targetPolicy"
      @saved="loadPolicies"
    />
  </div>
</template>

<style scoped>
.ext-ai-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
