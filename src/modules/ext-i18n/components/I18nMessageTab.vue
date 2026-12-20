<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ElBadge,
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
import { Check, Delete, Download, Edit, Plus, RefreshLeft, Upload } from '@element-plus/icons-vue';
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
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { reloadActiveDictCache } from '@/utils/dict';
import { DEFAULT_TENANT_ID } from '@/utils/http';
import { useSolidI18n } from '@/utils/locale';
import {
  deleteI18nMessages,
  exportI18nExcel,
  getI18nMessagePage,
  getI18nMissingSummary,
  upsertI18nMessage,
  type I18nLanguageVO,
  type I18nMessageMergedVO,
  type I18nMessagePageQuery,
  type I18nMissingSummaryVO,
} from '../api/i18n';
import { useI18nRuntime } from '../composables/useI18nRuntime';
import {
  I18N_CATEGORY_OPTIONS,
  I18N_PERMS,
  I18N_SOURCE_OPTIONS,
  resolveCategoryMeta,
  resolveUnhandledI18nErrorMessage,
  type I18nMessageCategory,
} from '../i18nHelper';
import I18nExcelImportDialog from './I18nExcelImportDialog.vue';
import I18nJsonExportDialog from './I18nJsonExportDialog.vue';
import I18nJsonImportDialog from './I18nJsonImportDialog.vue';
import I18nMessageFormDialog from './I18nMessageFormDialog.vue';

/**
 * 多语言治理 Tab 2 — 双视角词条管理：
 * 支持平台基线维护、租户基线合并视图与行内补译、未译缺失统计筛查、
 * 一键租户覆写与还原基线，以及 JSON/Excel 原子校验导入导出。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nMessageTab' });

const props = defineProps<{
  /** 全量语种清单。 */
  languages: I18nLanguageVO[];
  /** 语种清单是否已加载就绪。 */
  languagesReady: boolean;
  /** 表格满高开关。 */
  tableAutoHeight: boolean;
  /** 表格自适应高度模式。 */
  tableAutoHeightMode: TableAutoHeightMode;
}>();

const emit = defineEmits<{
  (e: 'missing-summary-change', summary: I18nMissingSummaryVO | null): void;
}>();

const STORAGE_KEY = 'ext:table:ext-i18n-messages';
const DEFAULT_HIDDEN_COLUMNS = ['updateTime'] as const;
const QUERY_FORM_COLS = { xs: 1, sm: 2, md: 3, lg: 4, xl: 4 } as const;

const router = useRouter();
const authStore = useAuthStore();
const permissionStore = usePermissionStore();
const tenantStore = useTenantStore();
const { t } = useSolidI18n();
const { reloadActiveBundleAfterMutation } = useI18nRuntime();

const tableRef = ref<AtengTableInstance<I18nMessageMergedVO>>();
const inlineDrafts = reactive<Record<string, string>>(Object.create(null) as Record<string, string>);
const inlineSavingKey = ref<string>('');
const missingSummary = ref<I18nMissingSummaryVO | null>(null);
const exportingMissing = ref<boolean>(false);
const exportingExcel = ref<boolean>(false);

const formDialogVisible = ref<boolean>(false);
const formDialogMode = ref<'create' | 'edit' | 'override'>('create');
const activeTargetRow = ref<I18nMessageMergedVO | null>(null);

const jsonImportVisible = ref<boolean>(false);
const jsonExportVisible = ref<boolean>(false);
const excelImportVisible = ref<boolean>(false);

const enabledLanguages = computed<I18nLanguageVO[]>(() =>
  props.languages.filter(item => item.status === 0),
);

const initialBaseLocale = computed<string>(() => {
  const defaultItem = enabledLanguages.value.find(item => item.isDefault) ?? props.languages[0];
  return defaultItem?.localeCode ?? 'zh-CN';
});

const initialTargetLocale = computed<string>(() => {
  const nonDefault = enabledLanguages.value.find(item => !item.isDefault);
  return nonDefault?.localeCode ?? initialBaseLocale.value;
});

const isPlatformScope = computed<boolean>(
  () => tenantStore.activeTenantId === DEFAULT_TENANT_ID && !tenantStore.isObservingTenant,
);

const canInlineSavePermission = computed<boolean>(
  () =>
    authStore.hasPermission(I18N_PERMS.MESSAGE_CREATE) ||
    authStore.hasPermission(I18N_PERMS.MESSAGE_UPDATE),
);
const canUpdateMessage = computed<boolean>(() => authStore.hasPermission(I18N_PERMS.MESSAGE_UPDATE));
const canDeleteMessage = computed<boolean>(() => authStore.hasPermission(I18N_PERMS.MESSAGE_DELETE));

const queryFiltersReady = ref<boolean>(false);

const pagination = usePagination<I18nMessageMergedVO, I18nMessagePageQuery>(
  params => getI18nMessagePage(params),
  {
    defaultSize: 20,
    ready: queryFiltersReady,
    defaultParams: (): Partial<I18nMessagePageQuery> => ({
      targetLocale: initialTargetLocale.value,
      baseLocale: initialBaseLocale.value,
      category: undefined,
      source: undefined,
      keyword: undefined,
      missingOnly: false,
      status: undefined,
    }),
  },
);

watch(
  [
    () => pagination.query.targetLocale,
    () => pagination.query.baseLocale,
    () => pagination.query.missingOnly,
  ],
  () => {
    if (!queryFiltersReady.value) {
      return;
    }
    pagination.query.current = 1;
    void pagination.refresh();
  },
);

const missingCount = computed<number>(() => missingSummary.value?.totalMissing ?? 0);

function asMessageRow(row: unknown): I18nMessageMergedVO {
  return row as I18nMessageMergedVO;
}

function hasOwnDraft(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(inlineDrafts, key);
}

function syncInlineDrafts(rows: readonly I18nMessageMergedVO[]): void {
  const activeKeys = new Set<string>();
  for (const row of rows) {
    activeKeys.add(row.messageKey);
    inlineDrafts[row.messageKey] = isPlatformScope.value
      ? row.effectiveValue ?? ''
      : row.overrideValue ?? '';
  }
  for (const existingKey of Object.keys(inlineDrafts)) {
    if (!activeKeys.has(existingKey)) {
      delete inlineDrafts[existingKey];
    }
  }
}

watch(
  () => pagination.records.value,
  records => {
    syncInlineDrafts(records);
  },
  { immediate: true },
);

watch(
  [() => props.languagesReady, initialTargetLocale, initialBaseLocale],
  ([ready, nextTarget, nextBase]) => {
    if (!ready) {
      queryFiltersReady.value = false;
      return;
    }
    const enabledCodes = new Set(props.languages.map(item => item.localeCode));
    if (!pagination.query.targetLocale || !enabledCodes.has(pagination.query.targetLocale)) {
      pagination.query.targetLocale = nextTarget;
    }
    if (!pagination.query.baseLocale || !enabledCodes.has(pagination.query.baseLocale)) {
      pagination.query.baseLocale = nextBase;
    }
    queryFiltersReady.value = Boolean(pagination.query.targetLocale);
  },
  { immediate: true },
);

async function loadMissingSummary(): Promise<void> {
  if (!props.languagesReady || !pagination.query.targetLocale) {
    return;
  }
  try {
    const summary = await getI18nMissingSummary({
      targetLocale: pagination.query.targetLocale,
      baseLocale: pagination.query.baseLocale,
    });
    missingSummary.value = summary;
    emit('missing-summary-change', summary);
  } catch {
    missingSummary.value = null;
    emit('missing-summary-change', null);
  }
}

watch(
  [
    () => props.languagesReady,
    () => pagination.query.targetLocale,
    () => pagination.query.baseLocale,
  ],
  ([ready]) => {
    if (ready) {
      void loadMissingSummary();
    }
  },
  { immediate: true },
);

function resolveSourceMeta(source: string): {
  label: string;
  tagType: 'info' | 'warning' | 'success';
} {
  if (source === 'OVERRIDE') {
    return { label: t('ui.i18n.msg.sourceOverride', '租户覆写'), tagType: 'warning' };
  }
  if (source === 'TENANT_ONLY') {
    return { label: t('ui.i18n.msg.sourceTenantOnly', '租户专属'), tagType: 'success' };
  }
  return { label: t('ui.i18n.msg.sourcePlatform', '平台基线'), tagType: 'info' };
}

function canInlineEditRow(row: I18nMessageMergedVO): boolean {
  if (!canInlineSavePermission.value) {
    return false;
  }
  if (isPlatformScope.value) {
    return row.canEdit;
  }
  return true;
}

const categoryOptions = computed(() =>
  I18N_CATEGORY_OPTIONS.map(item => {
    const keyMap: Record<I18nMessageCategory, string> = {
      UI: 'ui.i18n.msg.catUi',
      ERROR: 'ui.i18n.msg.catError',
      MENU: 'ui.i18n.msg.catMenu',
      DICT: 'ui.i18n.msg.catDict',
      ENUM: 'ui.i18n.msg.catEnum',
    };
    return { ...item, label: t(keyMap[item.value], item.label) };
  }),
);

const sourceOptions = computed(() =>
  I18N_SOURCE_OPTIONS.map(item => {
    const keyMap: Record<string, string> = {
      PLATFORM: 'ui.i18n.msg.sourcePlatform',
      OVERRIDE: 'ui.i18n.msg.sourceOverride',
      TENANT_ONLY: 'ui.i18n.msg.sourceTenantOnly',
    };
    return { ...item, label: t(keyMap[item.value] ?? '', item.label) };
  }),
);

function getInlinePlaceholder(row: I18nMessageMergedVO): string {
  if (!isPlatformScope.value && row.source === 'PLATFORM' && row.platformValue) {
    return `继承平台：${row.platformValue}（输入后保存即覆写）`;
  }
  if (row.baselineValue) {
    return `${row.baselineValue}`;
  }
  return t('ui.i18n.msg.inlinePlaceholder', '输入译文后点击保存');
}

async function syncAfterMessageMutation(
  affectedLocale?: string,
  affectedCategory?: I18nMessageCategory,
): Promise<void> {
  await Promise.all([pagination.refresh(), loadMissingSummary()]);

  const tasks: Promise<unknown>[] = [];
  if (!affectedCategory || affectedCategory === 'UI') {
    tasks.push(reloadActiveBundleAfterMutation(affectedLocale));
  }
  if (!affectedCategory || affectedCategory === 'DICT' || affectedCategory === 'ENUM') {
    tasks.push(reloadActiveDictCache());
  }
  if (!affectedCategory || affectedCategory === 'MENU') {
    tasks.push(
      permissionStore.buildRoutes(router).then(() => {
        permissionStore.syncExtensionProtectedRoutes(router, authStore.enabledExtensions);
      }),
    );
  }
  await Promise.allSettled(tasks);
}

async function handleInlineSave(row: I18nMessageMergedVO): Promise<void> {
  if (!canInlineEditRow(row) || inlineSavingKey.value) {
    return;
  }
  const rawDraft = hasOwnDraft(row.messageKey) ? inlineDrafts[row.messageKey] : '';
  const trimmed = (rawDraft ?? '').trim();
  if (!trimmed) {
    ElMessage.warning('请输入非空译文后再保存');
    return;
  }
  inlineSavingKey.value = row.messageKey;
  try {
    await upsertI18nMessage({
      localeCode: row.localeCode,
      category: row.category,
      messageKey: row.messageKey,
      messageValue: trimmed,
      status: row.status ?? 0,
      remark: row.remark ?? null,
    });
    ElMessage.success(`已保存词条【${row.messageKey}】译文`);
    await syncAfterMessageMutation(row.localeCode, row.category);
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '保存行内译文失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    inlineSavingKey.value = '';
  }
}

function openCreateDialog(): void {
  formDialogMode.value = 'create';
  activeTargetRow.value = null;
  formDialogVisible.value = true;
}

function openEditDialog(row: I18nMessageMergedVO): void {
  formDialogMode.value = 'edit';
  activeTargetRow.value = row;
  formDialogVisible.value = true;
}

function openOverrideDialog(row: I18nMessageMergedVO): void {
  formDialogMode.value = 'override';
  activeTargetRow.value = row;
  formDialogVisible.value = true;
}

async function handleRestoreBaseline(row: I18nMessageMergedVO): Promise<void> {
  const deleteId = row.overrideMessageId || row.id;
  if (!deleteId) {
    return;
  }
  await runConfirmedAction({
    title: '还原平台基线确认',
    message: `确认撤销当前租户对【${row.messageKey}】的个性化覆写，并立即恢复平台基线译文吗？`,
    confirmButtonText: '还原基线',
    successMessage: `已还原词条【${row.messageKey}】至平台基线`,
    errorFallback: '还原基线失败，请稍后重试',
    execute: () => deleteI18nMessages(deleteId),
    onSuccess: async () => {
      await syncAfterMessageMutation(row.localeCode, row.category);
    },
  });
}

async function handleDeleteMessage(row: I18nMessageMergedVO): Promise<void> {
  if (!row.id) {
    return;
  }
  await runConfirmedAction({
    title: '删除词条确认',
    message: `确认删除词条【${row.messageKey}】（${row.localeCode}）吗？此操作为物理删除。`,
    confirmButtonText: '确认删除',
    successMessage: `已删除词条【${row.messageKey}】`,
    errorFallback: '删除词条失败，请稍后重试',
    execute: () => deleteI18nMessages(row.id as string),
    onSuccess: async () => {
      await syncAfterMessageMutation(row.localeCode, row.category);
    },
  });
}

async function handleExportExcel(mode: 'ALL' | 'MISSING_TEMPLATE'): Promise<void> {
  const loadingState = mode === 'MISSING_TEMPLATE' ? exportingMissing : exportingExcel;
  if (loadingState.value) {
    return;
  }
  loadingState.value = true;
  try {
    await exportI18nExcel({
      targetLocale: pagination.query.targetLocale,
      baseLocale: pagination.query.baseLocale,
      category: pagination.query.category,
      keyword: pagination.query.keyword,
      source: pagination.query.source,
      mode,
    });
    ElMessage.success(
      mode === 'MISSING_TEMPLATE' ? '已导出待补译对比模板' : '已导出多语言词条台账',
    );
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '导出 Excel 文件失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    loadingState.value = false;
  }
}

async function handleFormSaved(info: {
  localeCode: string;
  category: I18nMessageCategory;
}): Promise<void> {
  await syncAfterMessageMutation(info.localeCode, info.category);
}

async function handleJsonImported(info: {
  localeCode: string;
  category: I18nMessageCategory;
}): Promise<void> {
  await syncAfterMessageMutation(info.localeCode, info.category);
}

async function handleExcelImported(): Promise<void> {
  await syncAfterMessageMutation();
}

function handleQueryReset(): void {
  pagination.query.targetLocale = initialTargetLocale.value;
  pagination.query.baseLocale = initialBaseLocale.value;
  pagination.query.missingOnly = false;
}

defineExpose({
  refresh: async () => {
    await Promise.all([pagination.refresh(), loadMissingSummary()]);
  },
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="i18n-msg-table"
      row-key="messageKey"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      :empty-description="t('ui.i18n.msg.empty', '暂无多语言词条数据')"
      :search-empty-description="t('ui.i18n.msg.searchEmpty', '未检索到匹配的词条记录')"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_FORM_COLS"
          :default-collapsed="false"
          :show-collapse="true"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
          @reset="handleQueryReset"
        >
          <el-form-item :label="t('ui.i18n.msg.targetLocale', '目标语种')" prop="targetLocale">
            <el-select
              v-model="pagination.query.targetLocale"
              data-testid="i18n-target-locale-select"
              :placeholder="t('ui.i18n.msg.targetLocalePlaceholder', '选择目标语种')"
            >
              <el-option
                v-for="lang in languages"
                :key="lang.localeCode"
                :label="`${lang.displayName} (${lang.localeCode})`"
                :value="lang.localeCode"
              />
            </el-select>
          </el-form-item>

          <el-form-item :label="t('ui.i18n.msg.baseLocale', '基准对照语种')" prop="baseLocale">
            <el-select
              v-model="pagination.query.baseLocale"
              data-testid="i18n-base-locale-select"
              :placeholder="t('ui.i18n.msg.baseLocalePlaceholder', '选择基准语种')"
            >
              <el-option
                v-for="lang in languages"
                :key="lang.localeCode"
                :label="`${lang.displayName} (${lang.localeCode})`"
                :value="lang.localeCode"
              />
            </el-select>
          </el-form-item>

          <el-form-item :label="t('ui.i18n.msg.category', '词条分类')" prop="category">
            <el-select
              v-model="pagination.query.category"
              clearable
              :placeholder="t('ui.i18n.msg.categoryAll', '全部分类')"
            >
              <el-option
                v-for="cat in categoryOptions"
                :key="cat.value"
                :label="cat.label"
                :value="cat.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item :label="t('ui.i18n.msg.source', '词条来源')" prop="source">
            <el-select
              v-model="pagination.query.source"
              clearable
              :placeholder="t('ui.i18n.msg.sourceAll', '全部来源')"
            >
              <el-option
                v-for="item in sourceOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item :label="t('ui.i18n.msg.keyword', '关键字')" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              clearable
              :placeholder="t('ui.i18n.msg.keywordPlaceholder', '匹配键名或译文')"
            />
          </el-form-item>

          <el-form-item :label="t('ui.i18n.msg.missingOnly', '仅看缺失')" prop="missingOnly">
            <div class="flex items-center gap-2">
              <el-switch
                v-model="pagination.query.missingOnly"
                data-testid="i18n-missing-only-switch"
                inline-prompt
                :active-text="t('ui.i18n.common.yes', '是')"
                :inactive-text="t('ui.i18n.common.no', '否')"
              />
              <el-badge
                :value="missingCount"
                :hidden="missingCount <= 0"
                :max="999"
                type="warning"
                class="tabular-nums"
              >
                <el-tag
                  size="small"
                  :type="missingCount > 0 ? 'warning' : 'success'"
                  effect="light"
                  class="tabular-nums"
                >
                  {{
                    missingCount > 0
                      ? t('ui.i18n.msg.missingCount', '未译 {count}', { count: missingCount })
                      : t('ui.i18n.msg.allTranslated', '已译齐')
                  }}
                </el-tag>
              </el-badge>
            </div>
          </el-form-item>
        </AtengQueryForm>
      </template>

      <template #toolbar-left>
        <div class="flex flex-wrap items-center gap-2">
          <el-button
            v-permission="I18N_PERMS.MESSAGE_CREATE"
            data-testid="i18n-msg-create-btn"
            native-type="button"
            type="primary"
            :icon="Plus"
            @click="openCreateDialog"
          >
            {{ t('ui.i18n.msg.create', '新增词条') }}
          </el-button>
          <el-button
            v-permission="I18N_PERMS.MESSAGE_IMPORT"
            data-testid="i18n-import-json-btn"
            native-type="button"
            plain
            :icon="Upload"
            @click="jsonImportVisible = true"
          >
            {{ t('ui.i18n.msg.importJson', '导入 JSON') }}
          </el-button>
          <el-button
            v-permission="I18N_PERMS.MESSAGE_EXPORT"
            data-testid="i18n-export-json-btn"
            native-type="button"
            plain
            :icon="Download"
            @click="jsonExportVisible = true"
          >
            {{ t('ui.i18n.msg.exportJson', '导出 JSON') }}
          </el-button>
          <el-button
            v-permission="I18N_PERMS.MESSAGE_IMPORT"
            data-testid="i18n-import-excel-btn"
            native-type="button"
            plain
            :icon="Upload"
            @click="excelImportVisible = true"
          >
            {{ t('ui.i18n.msg.importExcel', '导入 Excel') }}
          </el-button>
          <el-button
            v-permission="I18N_PERMS.MESSAGE_EXPORT"
            data-testid="i18n-export-excel-btn"
            native-type="button"
            plain
            :icon="Download"
            :loading="exportingExcel"
            @click="handleExportExcel('ALL')"
          >
            {{ t('ui.i18n.msg.exportExcel', '导出 Excel') }}
          </el-button>
          <el-button
            v-permission="I18N_PERMS.MESSAGE_EXPORT"
            data-testid="i18n-export-missing-btn"
            native-type="button"
            type="warning"
            plain
            :icon="Download"
            :loading="exportingMissing"
            @click="handleExportExcel('MISSING_TEMPLATE')"
          >
            {{ t('ui.i18n.msg.exportMissing', '导出缺失模板') }}
          </el-button>
        </div>
      </template>

      <el-table-column prop="messageKey" :label="t('ui.i18n.msg.colMessageKey', '词条键名')" min-width="200" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex items-center gap-1.5">
            <span class="font-mono-data truncate text-xs font-medium text-ink">
              {{ asMessageRow(row).messageKey }}
            </span>
            <el-tag
              v-if="asMessageRow(row).missing"
              size="small"
              type="warning"
              effect="light"
              class="shrink-0"
            >
              {{ t('ui.i18n.msg.missingTag', '缺失') }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="category" :label="t('ui.i18n.msg.colCategory', '分类')" width="124" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveCategoryMeta(asMessageRow(row).category).tagType"
            effect="plain"
          >
            {{ asMessageRow(row).category }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="source" :label="t('ui.i18n.msg.colSource', '来源')" width="104" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveSourceMeta(asMessageRow(row).source).tagType"
            effect="light"
          >
            {{ resolveSourceMeta(asMessageRow(row).source).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="baselineValue" :label="t('ui.i18n.msg.colBaselineValue', '基准对照原文')" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">
            {{ asMessageRow(row).baselineValue || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="effectiveValue" :label="t('ui.i18n.msg.colEffectiveValue', '目标语种译文（行内补译）')" min-width="280">
        <template #default="{ row }">
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-1.5">
              <el-input
                v-model="inlineDrafts[asMessageRow(row).messageKey]"
                :data-testid="`i18n-inline-input-${asMessageRow(row).messageKey}`"
                size="small"
                :disabled="!canInlineEditRow(asMessageRow(row))"
                :placeholder="getInlinePlaceholder(asMessageRow(row))"
                @keyup.enter="handleInlineSave(asMessageRow(row))"
              />
              <el-button
                v-if="canInlineEditRow(asMessageRow(row))"
                :data-testid="`i18n-inline-save-${asMessageRow(row).messageKey}`"
                native-type="button"
                size="small"
                type="primary"
                plain
                :icon="Check"
                :loading="inlineSavingKey === asMessageRow(row).messageKey"
                @click="handleInlineSave(asMessageRow(row))"
              >
                {{ t('ui.i18n.common.save', '保存') }}
              </el-button>
            </div>
            <div
              v-if="
                !isPlatformScope &&
                asMessageRow(row).source === 'PLATFORM' &&
                asMessageRow(row).platformValue
              "
              class="truncate text-[11px] text-ink-muted"
            >
              {{ asMessageRow(row).platformValue }}
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" :label="t('ui.i18n.msg.colUpdateTime', '更新时间')" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asMessageRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column :label="t('ui.i18n.common.actions', '操作')" width="184" fixed="right" align="center">
        <template #default="{ row }">
          <div class="inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="!isPlatformScope && asMessageRow(row).source === 'PLATFORM' && canInlineSavePermission"
              :data-testid="`i18n-override-btn-${asMessageRow(row).messageKey}`"
              native-type="button"
              type="warning"
              link
              size="small"
              :icon="Edit"
              @click="openOverrideDialog(asMessageRow(row))"
            >
              {{ t('ui.i18n.msg.override', '租户覆写') }}
            </el-button>

            <el-button
              v-if="asMessageRow(row).canEdit && asMessageRow(row).id && canUpdateMessage"
              native-type="button"
              type="primary"
              link
              size="small"
              :icon="Edit"
              @click="openEditDialog(asMessageRow(row))"
            >
              {{ t('ui.i18n.common.edit', '编辑') }}
            </el-button>

            <el-button
              v-if="
                !isPlatformScope &&
                (asMessageRow(row).canRestoreBaseline || asMessageRow(row).source === 'OVERRIDE') &&
                canDeleteMessage
              "
              :data-testid="`i18n-restore-baseline-btn-${asMessageRow(row).messageKey}`"
              native-type="button"
              type="warning"
              link
              size="small"
              :icon="RefreshLeft"
              @click="handleRestoreBaseline(asMessageRow(row))"
            >
              {{ t('ui.i18n.msg.restoreBaseline', '还原基线') }}
            </el-button>

            <el-button
              v-else-if="
                (isPlatformScope || asMessageRow(row).source === 'TENANT_ONLY') &&
                asMessageRow(row).canEdit &&
                asMessageRow(row).id &&
                canDeleteMessage
              "
              native-type="button"
              type="danger"
              link
              size="small"
              :icon="Delete"
              @click="handleDeleteMessage(asMessageRow(row))"
            >
              {{ t('ui.i18n.common.delete', '删除') }}
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <I18nMessageFormDialog
      v-model="formDialogVisible"
      :mode="formDialogMode"
      :languages="languages"
      :default-locale-code="pagination.query.targetLocale"
      :target-row="activeTargetRow"
      @saved="handleFormSaved"
    />

    <I18nJsonImportDialog
      v-model="jsonImportVisible"
      :languages="languages"
      :default-locale-code="pagination.query.targetLocale"
      @imported="handleJsonImported"
    />

    <I18nJsonExportDialog
      v-model="jsonExportVisible"
      :languages="languages"
      :default-locale-code="pagination.query.targetLocale"
      :is-tenant-scope="!isPlatformScope"
    />

    <I18nExcelImportDialog
      v-model="excelImportVisible"
      :languages="languages"
      :default-locale-code="pagination.query.targetLocale"
      :base-locale-code="pagination.query.baseLocale"
      @imported="handleExcelImported"
    />
  </div>
</template>

<style scoped></style>
