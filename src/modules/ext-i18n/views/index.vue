<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ElBadge, ElButton, ElEmpty, ElMessage, ElTabPane, ElTabs, ElTag, type TabPaneName } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { reloadActiveDictCache } from '@/utils/dict';
import { DEFAULT_TENANT_ID } from '@/utils/http';
import { useSolidI18n } from '@/utils/locale';
import {
  getPublicI18nLanguages,
  listI18nLanguages,
  refreshI18nCache,
  type I18nLanguageVO,
  type I18nMissingSummaryVO,
} from '../api/i18n';
import { useI18nRuntime } from '../composables/useI18nRuntime';
import { I18N_PERMS, resolveUnhandledI18nErrorMessage } from '../i18nHelper';
import I18nLanguageTab from '../components/I18nLanguageTab.vue';
import I18nMessageTab from '../components/I18nMessageTab.vue';

/**
 * 动态多语言治理单页双 Tab 主控视图（`ext/i18n/index` · 菜单 64000）：
 * 承载 Tab 1「语种管理」与 Tab 2「词条管理」，支持权限门控、缺失计数徽标联动与 L2 缓存手动刷新广播。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtI18n' });

type I18nTabKey = 'languages' | 'messages';

const router = useRouter();
const authStore = useAuthStore();
const permissionStore = usePermissionStore();
const tenantStore = useTenantStore();
const { t } = useSolidI18n();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();
const { reloadActiveBundleAfterMutation, refreshPublicLanguages } = useI18nRuntime();

const canListLanguages = computed<boolean>(() => authStore.hasPermission(I18N_PERMS.LANG_LIST));
const canListMessages = computed<boolean>(() => authStore.hasPermission(I18N_PERMS.MESSAGE_LIST));

const availableTabs = computed<I18nTabKey[]>(() => {
  const tabs: I18nTabKey[] = [];
  if (canListLanguages.value) {
    tabs.push('languages');
  }
  if (canListMessages.value) {
    tabs.push('messages');
  }
  return tabs;
});

const activeTab = ref<I18nTabKey>('languages');
const languages = ref<I18nLanguageVO[]>([]);
const languagesLoading = ref<boolean>(false);
const languagesReady = ref<boolean>(false);
const refreshingCache = ref<boolean>(false);
const missingSummary = ref<I18nMissingSummaryVO | null>(null);
const messageTabRef = ref<InstanceType<typeof I18nMessageTab>>();

const isPlatformWriteScope = computed<boolean>(
  () => tenantStore.activeTenantId === DEFAULT_TENANT_ID && !tenantStore.isObservingTenant,
);

const missingCount = computed<number>(() => missingSummary.value?.totalMissing ?? 0);

function syncActiveTab(): void {
  const allowed = availableTabs.value;
  if (allowed.length > 0 && !allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'languages';
  }
}

watch(
  availableTabs,
  () => {
    syncActiveTab();
  },
  { immediate: true },
);

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as I18nTabKey;
  if (availableTabs.value.includes(key)) {
    activeTab.value = key;
  }
}

async function loadLanguages(): Promise<void> {
  if (!canListLanguages.value && !canListMessages.value) {
    languagesReady.value = true;
    return;
  }
  languagesLoading.value = true;
  try {
    if (canListLanguages.value) {
      languages.value = await listI18nLanguages();
    } else {
      const publicRes = await getPublicI18nLanguages();
      languages.value = publicRes.languages;
    }
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '加载语种列表失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    languagesLoading.value = false;
    languagesReady.value = true;
  }
}

async function handleLanguagesChanged(): Promise<void> {
  await loadLanguages();
  await messageTabRef.value?.refresh();
}

async function handleRefreshCache(): Promise<void> {
  if (refreshingCache.value) {
    return;
  }
  refreshingCache.value = true;
  try {
    const result = await refreshI18nCache();
    await Promise.allSettled([
      refreshPublicLanguages(),
      reloadActiveBundleAfterMutation(),
      reloadActiveDictCache(),
      permissionStore.buildRoutes(router).then(() => {
        permissionStore.syncExtensionProtectedRoutes(router, authStore.enabledExtensions);
      }),
    ]);
    ElMessage.success(
      `已刷新 ${result.refreshedLanguages} 个语种共 ${result.refreshedBuckets} 个缓存桶并广播集群失效`,
    );
  } catch (error) {
    const msg = resolveUnhandledI18nErrorMessage(error, '刷新多语言缓存失败，请稍后重试');
    if (msg) {
      ElMessage.error(msg);
    }
  } finally {
    refreshingCache.value = false;
  }
}

function handleMissingSummaryChange(summary: I18nMissingSummaryVO | null): void {
  missingSummary.value = summary;
}

onMounted(() => {
  syncActiveTab();
  void loadLanguages();
});
</script>

<template>
  <section data-testid="i18n-page" :class="pageContainerClass">
    <header
      class="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-lg)] border border-border bg-surface px-4 py-3"
    >
      <div class="flex flex-col gap-0.5">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="m-0 text-base font-semibold text-ink">
            {{ t('ui.i18n.page.title', '多语言管理') }}
          </h1>
          <el-tag
            size="small"
            :type="isPlatformWriteScope ? 'primary' : 'warning'"
            effect="light"
          >
            {{
              isPlatformWriteScope
                ? t('ui.i18n.page.platformScope', '平台基线维护视角')
                : t('ui.i18n.page.tenantScope', '租户覆写合并视角')
            }}
          </el-tag>
        </div>
        <p class="m-0 text-xs text-ink-secondary">
          {{
            t(
              'ui.i18n.page.subtitle',
              '统一治理全局 BCP-47 语种、平台基线词条与租户个性覆写，支持原子级 JSON/Excel 导入导出与即时缓存广播。',
            )
          }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button
          v-permission="I18N_PERMS.CACHE_REFRESH"
          data-testid="i18n-cache-refresh-btn"
          native-type="button"
          type="primary"
          plain
          size="small"
          :icon="Refresh"
          :loading="refreshingCache"
          @click="handleRefreshCache"
        >
          {{ t('ui.i18n.msg.refreshCache', '刷新缓存') }}
        </el-button>
      </div>
    </header>

    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty :description="t('ui.i18n.page.noPermission', '当前账号暂无多语言管理访问权限')" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="i18n-tabs"
      class="ext-i18n-tabs"
      :class="{ 'ext-i18n-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canListLanguages" name="languages">
        <template #label>
          <span data-testid="i18n-tab-languages">
            {{ t('ui.i18n.tab.languages', '语种管理') }}
          </span>
        </template>
        <I18nLanguageTab
          :languages="languages"
          :loading="languagesLoading"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @refresh="loadLanguages"
          @languages-changed="handleLanguagesChanged"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canListMessages" name="messages">
        <template #label>
          <span data-testid="i18n-tab-messages" class="inline-flex items-center gap-1.5">
            <span>{{ t('ui.i18n.tab.messages', '词条管理') }}</span>
            <el-badge
              v-if="missingCount > 0"
              :value="missingCount"
              :max="999"
              type="warning"
              class="tabular-nums"
            />
          </span>
        </template>
        <I18nMessageTab
          ref="messageTabRef"
          :languages="languages"
          :languages-ready="languagesReady"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @missing-summary-change="handleMissingSummaryChange"
        />
      </el-tab-pane>
    </el-tabs>
  </section>
</template>

<style scoped>
.ext-i18n-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-i18n-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-i18n-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-i18n-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-i18n-tabs--stacked,
.ext-i18n-tabs--stacked :deep(.el-tabs__content),
.ext-i18n-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
