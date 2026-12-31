<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import {
  ElButton,
  ElEmpty,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTag,
} from 'element-plus';
import { ArrowDown, ArrowUp, Delete, Edit, Plus, Refresh, Upload, View } from '@element-plus/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  createPortalPreviewToken,
  deletePortalBlock,
  getPortalSite,
  listPortalBlocks,
  publishPortalBlock,
  reorderPortalBlocks,
  updatePortalBlockEnabled,
  type PortalBlockAdminVO,
  type PortalBlockStatus,
  type PortalPreviewTokenVO,
} from '../../api/portal';
import PortalBlockFormDrawer from '../../components/PortalBlockFormDrawer.vue';
import PortalPreviewResultDialog from '../../components/PortalPreviewResultDialog.vue';
import {
  PORTAL_BLOCK_STATUS_OPTIONS,
  PORTAL_BLOCK_TYPE_OPTIONS,
  PORTAL_PERMS,
  resolveBlockStatusMeta,
  resolveBlockTypeMeta,
} from '../../portalHelper';

/**
 * 门户首页结构化区块编排页（ext/portal/blocks/index · 菜单 70200）：
 * 承载 10 类受控区块一维排序编排、快速上下移动排序保存、显隐开关、发布/撤回、
 * 右侧强类型多语属性抽屉与顶部一键生成 10 分钟 ptk_ 首页草稿预览令牌。
 *
 * @author Ateng
 * @since 2026-12-31
 */
defineOptions({ name: 'ExtPortalBlocks' });

const authStore = useAuthStore();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('portal') && authStore.hasPermission(PORTAL_PERMS.BLOCK_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.BLOCK_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.BLOCK_UPDATE));
const canPublish = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.BLOCK_PUBLISH));
const canDelete = computed<boolean>(() => authStore.hasPermission(PORTAL_PERMS.BLOCK_DELETE));
const canPreview = computed<boolean>(
  () =>
    authStore.hasPermission(PORTAL_PERMS.PREVIEW_CREATE) ||
    authStore.hasPermission(PORTAL_PERMS.BLOCK_UPDATE),
);

const loading = ref<boolean>(false);
const previewing = ref<boolean>(false);
const reordering = ref<boolean>(false);
const filterBlockType = ref<string>('');
const filterStatus = ref<string>('');

const siteLocales = ref<string[]>(['zh-CN', 'en-US']);
const defaultLocale = ref<string>('zh-CN');
const blocks = ref<PortalBlockAdminVO[]>([]);

const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeBlockId = ref<string>('');

const previewDialogVisible = ref<boolean>(false);
const previewTokenResult = ref<PortalPreviewTokenVO | null>(null);

function resolveBlockTitle(block: PortalBlockAdminVO): string {
  const defaultTr = block.translations.find(tr => tr.localeCode === defaultLocale.value);
  if (defaultTr?.title?.trim()) {
    return defaultTr.title.trim();
  }
  const anyTr = block.translations.find(tr => tr.title?.trim());
  return anyTr?.title?.trim() || block.blockCode;
}

async function loadSiteLocales(): Promise<void> {
  if (!authStore.hasPermission(PORTAL_PERMS.SITE_VIEW)) {
    return;
  }
  try {
    const site = await getPortalSite();
    if (site.enabledLocales.length > 0) {
      siteLocales.value = site.enabledLocales;
      defaultLocale.value = site.defaultLocale || site.enabledLocales[0] || 'zh-CN';
    }
  } catch {
    // 无站点配置权限时保持默认语种列表
  }
}

async function loadBlocks(): Promise<void> {
  if (!extensionReady.value) return;
  loading.value = true;
  try {
    blocks.value = await listPortalBlocks({
      pageKey: 'HOME',
      blockType: filterBlockType.value || undefined,
      status: filterStatus.value || undefined,
    });
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '加载首页区块列表失败'));
    }
  } finally {
    loading.value = false;
  }
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeBlockId.value = '';
  drawerVisible.value = true;
}

function openEditDrawer(block: PortalBlockAdminVO): void {
  drawerMode.value = 'edit';
  activeBlockId.value = block.id;
  drawerVisible.value = true;
}

async function handleToggleEnabled(block: PortalBlockAdminVO, nextVal: boolean): Promise<void> {
  if (!canUpdate.value) return;
  const target: 0 | 1 = nextVal ? 1 : 0;
  try {
    const updated = await updatePortalBlockEnabled(block.id, target);
    block.enabled = updated.enabled;
    ElMessage.success(target === 1 ? '已开启该区块展示' : '已隐藏该区块');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换区块显隐失败'));
    }
  }
}

async function handleTogglePublish(block: PortalBlockAdminVO): Promise<void> {
  if (!canPublish.value) return;
  const targetStatus: PortalBlockStatus = block.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
  const label = targetStatus === 'PUBLISHED' ? '发布' : '撤回草稿';
  try {
    const updated = await publishPortalBlock(block.id, targetStatus);
    block.status = updated.status;
    ElMessage.success(`区块【${block.blockCode}】已${label}`);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, `${label}区块失败`));
    }
  }
}

async function handleMoveBlock(index: number, delta: -1 | 1): Promise<void> {
  if (!canUpdate.value || reordering.value) return;
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= blocks.value.length) return;

  const cloned = [...blocks.value];
  const current = cloned[index];
  const swapped = cloned[targetIndex];
  if (!current || !swapped) return;
  cloned[index] = swapped;
  cloned[targetIndex] = current;

  const items = cloned.map((item, idx) => ({
    id: item.id,
    sort: (idx + 1) * 10,
  }));

  reordering.value = true;
  try {
    await reorderPortalBlocks(items);
    cloned.forEach((item, idx) => {
      item.sort = (idx + 1) * 10;
    });
    blocks.value = cloned;
    ElMessage.success('首页区块顺序已更新');
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '保存区块顺序失败'));
    }
  } finally {
    reordering.value = false;
  }
}

async function handleDeleteBlock(block: PortalBlockAdminVO): Promise<void> {
  if (!canDelete.value) return;
  try {
    await ElMessageBox.confirm(
      `确认删除首页区块【${resolveBlockTitle(block)} (${block.blockCode})】吗？删除后将无法恢复。`,
      '删除首页区块确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }

  try {
    await deletePortalBlock(block.id);
    ElMessage.success('已删除首页区块');
    await loadBlocks();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '删除首页区块失败'));
    }
  }
}

async function handleGenerateHomePreview(): Promise<void> {
  if (!canPreview.value || previewing.value) return;
  previewing.value = true;
  try {
    previewTokenResult.value = await createPortalPreviewToken({
      targetType: 'HOME',
      locale: defaultLocale.value,
    });
    previewDialogVisible.value = true;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '生成首页草稿预览令牌失败'));
    }
  } finally {
    previewing.value = false;
  }
}

onMounted(() => {
  void Promise.all([loadSiteLocales(), loadBlocks()]);
});

let activatedOnce = false;
onActivated(() => {
  if (!activatedOnce) {
    activatedOnce = true;
    return;
  }
  if (extensionReady.value) {
    void loadBlocks();
  }
});
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-portal-blocks-page"
    class="flex flex-col gap-4"
  >
    <!-- 顶部操作栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface px-5 py-4"
    >
      <div class="flex flex-wrap items-center gap-2">
        <el-select
          v-model="filterBlockType"
          clearable
          placeholder="全部 10 类受控区块"
          class="w-48"
          @change="loadBlocks"
        >
          <el-option
            v-for="item in PORTAL_BLOCK_TYPE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>

        <el-select
          v-model="filterStatus"
          clearable
          placeholder="全部发布状态"
          class="w-36"
          @change="loadBlocks"
        >
          <el-option
            v-for="item in PORTAL_BLOCK_STATUS_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>

        <el-button native-type="button" :icon="Refresh" @click="loadBlocks">刷新</el-button>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <el-button
          v-if="canPreview"
          data-testid="portal-home-preview-btn"
          native-type="button"
          plain
          :icon="View"
          :loading="previewing"
          @click="handleGenerateHomePreview"
        >
          一键草稿预览
        </el-button>
        <el-button
          v-if="canCreate"
          data-testid="portal-block-create-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增受控区块
        </el-button>
      </div>
    </div>

    <!-- 一维受控区块列表 -->
    <div
      v-loading="loading"
      class="flex flex-col gap-3 rounded-[var(--solid-radius-md)] border border-border bg-surface p-5"
    >
      <el-empty v-if="blocks.length === 0" description="暂无首页区块，点击右上角新增受控区块" />

      <article
        v-for="(block, index) in blocks"
        :key="block.id"
        :data-testid="`portal-block-card-${block.id}`"
        class="flex flex-wrap items-center justify-between gap-4 rounded-[var(--solid-radius-md)] border border-border bg-surface-subtle px-4 py-3"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="tabular-nums text-xs font-semibold text-ink-muted">#{{ index + 1 }}</span>
            <el-tag :type="resolveBlockTypeMeta(block.blockType).tagType" size="small">
              {{ resolveBlockTypeMeta(block.blockType).label }}
            </el-tag>
            <el-tag :type="resolveBlockStatusMeta(block.status).tagType" size="small" effect="plain">
              {{ resolveBlockStatusMeta(block.status).label }}
            </el-tag>
            <span class="truncate text-sm font-semibold text-ink">
              {{ resolveBlockTitle(block) }}
            </span>
            <code class="text-xs text-ink-muted">{{ block.blockCode }}</code>
          </div>
          <div class="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span class="tabular-nums">排序号：{{ block.sort }}</span>
            <span>语种译文：{{ block.translations.map(t => t.localeCode).join(', ') || '-' }}</span>
            <span v-if="block.updateTime" class="tabular-nums">更新：{{ block.updateTime }}</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <el-switch
            v-if="canUpdate"
            :model-value="block.enabled === 1"
            inline-prompt
            active-text="显"
            inactive-text="隐"
            :aria-label="`切换区块 ${block.blockCode} 显隐`"
            @change="val => handleToggleEnabled(block, Boolean(val))"
          />

          <el-button
            v-if="canUpdate"
            :data-testid="`portal-block-up-${block.id}`"
            native-type="button"
            size="small"
            plain
            :icon="ArrowUp"
            :disabled="index === 0 || reordering || Boolean(filterBlockType || filterStatus)"
            :aria-label="`上移区块 ${block.blockCode}`"
            @click="handleMoveBlock(index, -1)"
          />
          <el-button
            v-if="canUpdate"
            :data-testid="`portal-block-down-${block.id}`"
            native-type="button"
            size="small"
            plain
            :icon="ArrowDown"
            :disabled="
              index === blocks.length - 1 || reordering || Boolean(filterBlockType || filterStatus)
            "
            :aria-label="`下移区块 ${block.blockCode}`"
            @click="handleMoveBlock(index, 1)"
          />

          <el-button
            v-if="canPublish"
            :data-testid="`portal-block-publish-${block.id}`"
            native-type="button"
            size="small"
            type="success"
            link
            :icon="Upload"
            @click="handleTogglePublish(block)"
          >
            {{ block.status === 'PUBLISHED' ? '撤回草稿' : '发布' }}
          </el-button>

          <el-button
            v-if="canUpdate"
            :data-testid="`portal-block-edit-${block.id}`"
            native-type="button"
            size="small"
            type="primary"
            link
            :icon="Edit"
            @click="openEditDrawer(block)"
          >
            配置
          </el-button>

          <el-button
            v-if="canDelete"
            :data-testid="`portal-block-delete-${block.id}`"
            native-type="button"
            size="small"
            type="danger"
            link
            :icon="Delete"
            @click="handleDeleteBlock(block)"
          >
            删除
          </el-button>
        </div>
      </article>
    </div>

    <PortalBlockFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :block-id="activeBlockId"
      :locales="siteLocales"
      :default-locale="defaultLocale"
      @saved="loadBlocks"
    />

    <PortalPreviewResultDialog v-model:visible="previewDialogVisible" :preview="previewTokenResult" />
  </section>
</template>

<style scoped></style>
