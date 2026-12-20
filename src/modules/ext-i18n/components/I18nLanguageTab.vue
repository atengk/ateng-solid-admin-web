<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ElAlert,
  ElButton,
  ElMessage,
  ElSwitch,
  ElTableColumn,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { Delete, Edit, Plus, Star } from '@element-plus/icons-vue';
import { AtengTable, type TableAutoHeightMode } from '@atengk/element-plus';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import type { CommonStatus } from '@/api/types';
import { DEFAULT_TENANT_ID } from '@/utils/http';
import { useSolidI18n } from '@/utils/locale';
import {
  deleteI18nLanguage,
  setDefaultI18nLanguage,
  updateI18nLanguageStatus,
  type I18nLanguageVO,
} from '../api/i18n';
import { useI18nRuntime } from '../composables/useI18nRuntime';
import { I18N_PERMS, resolveUnhandledI18nErrorMessage } from '../i18nHelper';
import I18nLanguageFormDialog from './I18nLanguageFormDialog.vue';

/**
 * 多语言治理 Tab 1 — 全局语种管理：
 * 严格执行“仅平台默认租户非观察态 + `ext:i18n:lang-manage` 可写”双门禁，
 * 普通租户与跨租户观察态只读展示可用语种并提示边界；受保护语种禁用停用/删除并附语义提示。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nLanguageTab' });

const props = defineProps<{
  /** 全量语种列表（由父页面统一拉取同步）。 */
  languages: I18nLanguageVO[];
  /** 加载中状态。 */
  loading: boolean;
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'languages-changed'): void;
}>();

const STORAGE_KEY = 'ext:table:ext-i18n-languages';

const authStore = useAuthStore();
const tenantStore = useTenantStore();
const { t } = useSolidI18n();
const { refreshPublicLanguages } = useI18nRuntime();

const statusUpdatingId = ref<string>('');
const defaultUpdatingId = ref<string>('');
const dialogVisible = ref<boolean>(false);
const dialogMode = ref<'create' | 'edit'>('create');
const editingLanguageId = ref<string | undefined>(undefined);

const canManageLanguage = computed<boolean>(
  () =>
    authStore.hasPermission(I18N_PERMS.LANG_MANAGE) &&
    tenantStore.ownerTenantId === DEFAULT_TENANT_ID &&
    tenantStore.activeTenantId === DEFAULT_TENANT_ID &&
    !tenantStore.isObservingTenant,
);

const enabledLanguageCount = computed<number>(
  () => props.languages.filter(item => item.status === 0).length,
);

const platformOnlyTip = computed<string>(() =>
  t(
    'ui.i18n.lang.platformOnlyTip',
    '仅平台默认租户（非观察态）可维护全局语种配置，当前为只读视图',
  ),
);

function asLanguageRow(row: unknown): I18nLanguageVO {
  return row as I18nLanguageVO;
}

function isStatusSwitchDisabled(row: I18nLanguageVO): boolean {
  if (!canManageLanguage.value || statusUpdatingId.value === row.id) {
    return true;
  }
  if (row.isDefault && row.status === 0) {
    return true;
  }
  return row.status === 0 && enabledLanguageCount.value <= 1;
}

function getStatusSwitchReason(row: I18nLanguageVO): string | undefined {
  if (!canManageLanguage.value) {
    return platformOnlyTip.value;
  }
  if (row.isDefault && row.status === 0) {
    return t('ui.i18n.lang.defaultProtectedTip', '系统默认语种受保护，禁止停用');
  }
  if (row.status === 0 && enabledLanguageCount.value <= 1) {
    return t('ui.i18n.lang.lastEnabledTip', '系统至少须保留一个启用态语种');
  }
  return undefined;
}

function openCreateDialog(): void {
  if (!canManageLanguage.value) {
    return;
  }
  dialogMode.value = 'create';
  editingLanguageId.value = undefined;
  dialogVisible.value = true;
}

function openEditDialog(row: I18nLanguageVO): void {
  if (!canManageLanguage.value) {
    return;
  }
  dialogMode.value = 'edit';
  editingLanguageId.value = row.id;
  dialogVisible.value = true;
}

async function syncAfterLanguageMutation(): Promise<void> {
  await refreshPublicLanguages();
  emit('languages-changed');
}

async function handleToggleStatus(row: I18nLanguageVO, enabled: boolean): Promise<void> {
  if (isStatusSwitchDisabled(row)) {
    return;
  }
  const nextStatus: CommonStatus = enabled ? 0 : 1;
  if (nextStatus === row.status) {
    return;
  }
  statusUpdatingId.value = row.id;
  try {
    await updateI18nLanguageStatus(row.id, nextStatus);
    ElMessage.success(
      nextStatus === 0 ? `已启用语种【${row.displayName}】` : `已停用语种【${row.displayName}】`,
    );
    await syncAfterLanguageMutation();
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '切换语种状态失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleSetDefault(row: I18nLanguageVO): Promise<void> {
  if (!canManageLanguage.value || row.isDefault || row.status !== 0 || defaultUpdatingId.value) {
    return;
  }
  defaultUpdatingId.value = row.id;
  try {
    await setDefaultI18nLanguage(row.id);
    ElMessage.success(`已将【${row.displayName} (${row.localeCode})】设为系统默认语种`);
    await syncAfterLanguageMutation();
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '设置系统默认语种失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    defaultUpdatingId.value = '';
  }
}

async function handleDelete(row: I18nLanguageVO): Promise<void> {
  if (!canManageLanguage.value || row.isDefault) {
    return;
  }
  await runConfirmedAction({
    title: '删除语种确认',
    message: `确认删除语种【${row.displayName}】（${row.localeCode}）吗？若该语种下仍关联词条将被拦截。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除语种【${row.displayName}】`,
    errorFallback: '删除语种失败，请确认该语种下无关联词条后重试',
    execute: () => deleteI18nLanguage(row.id),
    onSuccess: async () => {
      await syncAfterLanguageMutation();
    },
  });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-3">
    <el-alert
      v-if="!canManageLanguage"
      data-testid="i18n-lang-readonly-banner"
      type="info"
      :closable="false"
      show-icon
      :title="platformOnlyTip"
      class="shrink-0"
    />

    <AtengTable
      :data="languages"
      :loading="loading"
      data-testid="i18n-lang-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :show-pagination="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      :empty-description="t('ui.i18n.lang.empty', '暂无语种配置')"
      @refresh="emit('refresh')"
    >
      <template v-if="canManageLanguage" #toolbar-left>
        <el-button
          v-permission="I18N_PERMS.LANG_MANAGE"
          data-testid="i18n-lang-create-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDialog"
        >
          {{ t('ui.i18n.lang.create', '新增语种') }}
        </el-button>
      </template>

      <el-table-column prop="localeCode" :label="t('ui.i18n.lang.colLocaleCode', '语种编码')" width="136">
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="font-mono-data font-medium text-ink">
              {{ asLanguageRow(row).localeCode }}
            </span>
            <el-tag
              v-if="asLanguageRow(row).isDefault"
              size="small"
              type="primary"
              effect="light"
            >
              {{ t('ui.i18n.lang.defaultTag', '默认') }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="displayName" :label="t('ui.i18n.lang.colDisplayName', '母语展示名称')" min-width="150" show-overflow-tooltip>
        <template #default="{ row }">
          <span :lang="asLanguageRow(row).localeCode" class="font-medium text-ink">
            {{ asLanguageRow(row).displayName }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="englishName" :label="t('ui.i18n.lang.colEnglishName', '英文名称')" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-ink-regular">{{ asLanguageRow(row).englishName || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="sort" :label="t('ui.i18n.lang.colSort', '排序')" width="84" align="center">
        <template #default="{ row }">
          <span class="tabular-nums font-mono-data text-ink-secondary">
            {{ asLanguageRow(row).sort }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="status" :label="t('ui.i18n.lang.colStatus', '状态')" width="100" align="center">
        <template #default="{ row }">
          <el-tooltip
            :disabled="!getStatusSwitchReason(asLanguageRow(row))"
            :content="getStatusSwitchReason(asLanguageRow(row))"
            placement="top"
          >
            <span class="inline-flex">
              <el-switch
                :data-testid="`i18n-lang-status-switch-${asLanguageRow(row).localeCode}`"
                :model-value="asLanguageRow(row).status === 0"
                :aria-label="`${t('ui.i18n.lang.colStatus', '状态')}: ${asLanguageRow(row).displayName}`"
                :loading="statusUpdatingId === asLanguageRow(row).id"
                :disabled="isStatusSwitchDisabled(asLanguageRow(row))"
                inline-prompt
                :active-text="t('ui.i18n.lang.statusEnabled', '启用')"
                :inactive-text="t('ui.i18n.lang.statusDisabled', '停用')"
                @change="val => handleToggleStatus(asLanguageRow(row), Boolean(val))"
              />
            </span>
          </el-tooltip>
        </template>
      </el-table-column>

      <el-table-column prop="remark" :label="t('ui.i18n.lang.colRemark', '备注')" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">{{ asLanguageRow(row).remark || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="canManageLanguage"
        :label="t('ui.i18n.common.actions', '操作')"
        width="232"
        fixed="right"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div class="ext-i18n-lang-actions inline-flex items-center justify-center gap-3 whitespace-nowrap">
            <el-button
              :data-testid="`i18n-lang-default-btn-${asLanguageRow(row).localeCode}`"
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="Star"
              :loading="defaultUpdatingId === asLanguageRow(row).id"
              :disabled="asLanguageRow(row).isDefault || asLanguageRow(row).status !== 0"
              @click="handleSetDefault(asLanguageRow(row))"
            >
              {{ t('ui.i18n.lang.setDefault', '设为默认') }}
            </el-button>
            <el-button
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="Edit"
              @click="openEditDialog(asLanguageRow(row))"
            >
              {{ t('ui.i18n.common.edit', '编辑') }}
            </el-button>
            <el-button
              :data-testid="`i18n-lang-delete-btn-${asLanguageRow(row).localeCode}`"
              native-type="button"
              type="danger"
              link
              size="small"
              :icon="Delete"
              :disabled="asLanguageRow(row).isDefault"
              @click="handleDelete(asLanguageRow(row))"
            >
              {{ t('ui.i18n.common.delete', '删除') }}
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <I18nLanguageFormDialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :language-id="editingLanguageId"
      @saved="syncAfterLanguageMutation"
    />
  </div>
</template>

<style scoped>
.ext-i18n-lang-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
