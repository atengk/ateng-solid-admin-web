<script setup lang="ts">
import { computed, onActivated, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElImage,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import { AtengQueryForm, AtengTable, type AtengTableInstance } from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  deleteMallBanner,
  getMallBannerPage,
  updateMallBannerStatus,
  type MallBannerPageQuery,
  type MallBannerVO,
  type MallBinaryStatus,
} from '../../api/mall';
import MallBannerFormDrawer from '../../components/MallBannerFormDrawer.vue';
import {
  MALL_BANNER_LINK_TYPE_OPTIONS,
  MALL_BINARY_STATUS_OPTIONS,
  MALL_PERMS,
  resolveBannerLinkMeta,
} from '../../mallHelper';

/**
 * 后台首页轮播配置页（ext/mall/banners/index · 菜单 67100）：
 * 支持分页筛选、公开素材上传（folder=banner）、站内白名单跳转目标选择器、排序与启停开关。
 *
 * @author Ateng
 * @since 2026-12-25
 */
defineOptions({ name: 'ExtMallBanners' });

const STORAGE_KEY = 'ext:table:ext-mall-banners';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'createTime'] as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('mall') && authStore.hasPermission(MALL_PERMS.BANNER_LIST),
);
const canCreate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.BANNER_CREATE));
const canUpdate = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.BANNER_UPDATE));
const canDelete = computed<boolean>(() => authStore.hasPermission(MALL_PERMS.BANNER_DELETE));
const hasRowActions = computed<boolean>(() => canUpdate.value || canDelete.value);

const tableRef = ref<AtengTableInstance<MallBannerVO>>();
const statusUpdatingId = ref<string>('');
const drawerVisible = ref<boolean>(false);
const drawerMode = ref<'create' | 'edit'>('create');
const activeBanner = ref<MallBannerVO | null>(null);

const pagination = usePagination<MallBannerVO, MallBannerPageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<MallBannerVO>([], 0));
    }
    return getMallBannerPage({
      ...rawParams,
      title: rawParams.title?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      title: undefined,
      linkType: undefined,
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

function asBannerRow(row: unknown): MallBannerVO {
  return row as MallBannerVO;
}

function openCreateDrawer(): void {
  drawerMode.value = 'create';
  activeBanner.value = null;
  drawerVisible.value = true;
}

function openEditDrawer(row: MallBannerVO): void {
  drawerMode.value = 'edit';
  activeBanner.value = row;
  drawerVisible.value = true;
}

async function handleToggleStatus(row: MallBannerVO, nextEnabled: boolean): Promise<void> {
  if (!canUpdate.value || statusUpdatingId.value === row.id) {
    return;
  }
  const nextStatus: MallBinaryStatus = nextEnabled ? 0 : 1;
  if (row.status === nextStatus) {
    return;
  }
  statusUpdatingId.value = row.id;
  try {
    await updateMallBannerStatus(row.id, nextStatus);
    row.status = nextStatus;
    ElMessage.success(
      nextStatus === 0 ? `已启用轮播【${row.title}】` : `已停用轮播【${row.title}】`,
    );
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '切换轮播状态失败，请稍后重试'));
    }
  } finally {
    statusUpdatingId.value = '';
  }
}

async function handleDelete(row: MallBannerVO): Promise<void> {
  if (!canDelete.value) {
    return;
  }
  await runConfirmedAction({
    title: '删除首页轮播确认',
    message: `确认删除首页轮播【${row.title}】吗？`,
    confirmButtonText: '确认删除',
    successMessage: `已删除轮播【${row.title}】`,
    errorFallback: '删除轮播失败，请稍后重试',
    execute: async () => {
      await deleteMallBanner(row.id);
      await pagination.refresh();
    },
  });
}
</script>

<template>
  <section v-if="extensionReady" data-testid="ext-mall-banners-page" :class="pageContainerClass">
    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="mall-banners-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无首页轮播配置"
      search-empty-description="未检索到匹配的轮播配置"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="轮播标题" prop="title">
            <el-input
              v-model="pagination.query.title"
              clearable
              placeholder="模糊检索轮播标题"
            />
          </el-form-item>

          <el-form-item label="跳转类型" prop="linkType">
            <el-select v-model="pagination.query.linkType" clearable placeholder="全部类型">
              <el-option
                v-for="item in MALL_BANNER_LINK_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="状态" prop="status">
            <el-select v-model="pagination.query.status" clearable placeholder="全部状态">
              <el-option
                v-for="item in MALL_BINARY_STATUS_OPTIONS"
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
          v-if="canCreate"
          data-testid="mall-banner-add-btn"
          native-type="button"
          type="primary"
          :icon="Plus"
          @click="openCreateDrawer"
        >
          新增轮播
        </el-button>
      </template>

      <el-table-column prop="id" label="轮播 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asBannerRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="imageUrl" label="预览图" width="104" align="center">
        <template #default="{ row }">
          <el-image
            v-if="asBannerRow(row).imageUrl"
            :src="asBannerRow(row).imageUrl"
            :preview-src-list="[asBannerRow(row).imageUrl]"
            preview-teleported
            fit="cover"
            :alt="`${asBannerRow(row).title}预览`"
            class="h-10 w-20 rounded-[var(--solid-radius-sm)] border border-border"
          />
          <span v-else class="text-xs text-ink-muted">--</span>
        </template>
      </el-table-column>

      <el-table-column prop="title" label="轮播标题" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-medium text-ink">{{ asBannerRow(row).title }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="linkType" label="跳转类型" width="108" align="center">
        <template #default="{ row }">
          <el-tag
            size="small"
            :type="resolveBannerLinkMeta(asBannerRow(row).linkType).tagType"
            :effect="resolveBannerLinkMeta(asBannerRow(row).linkType).effect"
          >
            {{ resolveBannerLinkMeta(asBannerRow(row).linkType).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="linkTarget" label="跳转目标 ID" width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asBannerRow(row).linkTarget || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="sort" label="排序" width="80" align="center">
        <template #default="{ row }">
          <span class="tabular-nums text-xs">{{ asBannerRow(row).sort }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="status" label="状态" width="88" align="center">
        <template #default="{ row }">
          <el-switch
            :model-value="asBannerRow(row).status === 0"
            :data-testid="`mall-banner-status-switch-${asBannerRow(row).id}`"
            :aria-label="`切换轮播 ${asBannerRow(row).title} 状态`"
            :loading="statusUpdatingId === asBannerRow(row).id"
            :disabled="!canUpdate || statusUpdatingId === asBannerRow(row).id"
            inline-prompt
            active-text="启用"
            inactive-text="停用"
            @change="val => handleToggleStatus(asBannerRow(row), Boolean(val))"
          />
        </template>
      </el-table-column>

      <el-table-column prop="createTime" label="创建时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asBannerRow(row).createTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="updateTime" label="更新时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asBannerRow(row).updateTime || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasRowActions"
        label="操作"
        width="160"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <div class="ext-mall-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canUpdate"
              :data-testid="`mall-banner-edit-btn-${asBannerRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openEditDrawer(asBannerRow(row))"
            >
              编辑
            </el-button>
            <el-button
              v-if="canDelete"
              :data-testid="`mall-banner-delete-btn-${asBannerRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="handleDelete(asBannerRow(row))"
            >
              删除
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <MallBannerFormDrawer
      v-model="drawerVisible"
      :mode="drawerMode"
      :banner="activeBanner"
      @saved="pagination.refresh"
    />
  </section>
</template>

<style scoped>
.ext-mall-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
