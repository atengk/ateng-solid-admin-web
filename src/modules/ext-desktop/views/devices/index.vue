<script setup lang="ts">
import { computed, onActivated, onUnmounted, ref } from 'vue';
import {
  ElButton,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTableColumn,
  ElTag,
} from 'element-plus';
import { Check, CopyDocument } from '@element-plus/icons-vue';
import { createPageResult } from '@atengk/core';
import {
  AtengQueryForm,
  AtengTable,
  type AtengTableInstance,
} from '@atengk/element-plus';
import { usePagination } from '@atengk/vue';
import {
  QUERY_COLS_THREE_ITEMS,
  QUERY_FORM_LOADING_DELAY,
  useListTableLayout,
} from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import { isGlobalHandledHttpError, resolveContextualErrorMessage } from '@/utils/http';
import {
  getDesktopDevicePage,
  trustDesktopDevice,
  type DesktopDevicePageQuery,
  type DesktopDeviceVO,
} from '../../api/desktop';
import DesktopDeviceActionDialog from '../../components/DesktopDeviceActionDialog.vue';
import DesktopDeviceDetailDrawer from '../../components/DesktopDeviceDetailDrawer.vue';
import {
  DESKTOP_DEVICE_TRUST_CONFIRM_TIP,
  DESKTOP_DEVICE_TRUST_STATUS_OPTIONS,
  DESKTOP_OS_TYPE_OPTIONS,
  DESKTOP_PERMS,
  canRevokeDeviceStatus,
  canTrustDeviceStatus,
  canWipeDeviceStatus,
  copyTextToClipboard,
  formatDeviceOsSummary,
  resolveDesktopChannelMeta,
  resolveDesktopTrustStatusMeta,
} from '../../desktopHelper';

/**
 * 租户桌面终端信任治理页（ext/desktop/devices/index · 菜单 68200 · platform_only=0）：
 * 支持按 4 态信任状态、操作系统与关键词筛选，展示截断可一键复制的设备指纹与心跳快照，
 * 并按终端实时状态与细粒度权限动态呈现详情、仅吊销、高危远程擦除与恢复信任操作。
 *
 * @author Ateng
 * @since 2026-12-30
 */
defineOptions({ name: 'ExtDesktopDevices' });

const STORAGE_KEY = 'ext:table:ext-desktop-devices';
const DEFAULT_HIDDEN_COLUMNS = ['id', 'userId', 'osVersion', 'revokeReason', 'wipedAt'] as const;

const authStore = useAuthStore();
const { pageContainerClass, tableAutoHeight, tableAutoHeightMode } = useListTableLayout();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('desktop') && authStore.hasPermission(DESKTOP_PERMS.DEVICE_LIST),
);
const canListDevice = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.DEVICE_LIST),
);
const canRevokeDevice = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.DEVICE_REVOKE),
);
const canWipeDevice = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.DEVICE_WIPE),
);
const canTrustDevice = computed<boolean>(() =>
  authStore.hasPermission(DESKTOP_PERMS.DEVICE_TRUST),
);

const tableRef = ref<AtengTableInstance<DesktopDeviceVO>>();
const trustingId = ref<string>('');

const copiedRowId = ref<string>('');
const copyLiveMessage = ref<string>('');
let copyResetTimer: ReturnType<typeof setTimeout> | undefined;

const detailDrawerVisible = ref<boolean>(false);
const activeDetailId = ref<string | undefined>(undefined);

const actionDialogVisible = ref<boolean>(false);
const actionDialogMode = ref<'revoke' | 'wipe'>('revoke');
const activeActionDevice = ref<DesktopDeviceVO | null>(null);

const pagination = usePagination<DesktopDeviceVO, DesktopDevicePageQuery>(
  rawParams => {
    if (!extensionReady.value) {
      return Promise.resolve(createPageResult<DesktopDeviceVO>([], 0));
    }
    return getDesktopDevicePage({
      ...rawParams,
      keyword: rawParams.keyword?.trim() || undefined,
    });
  },
  {
    defaultSize: 10,
    manual: !extensionReady.value,
    defaultParams: {
      trustStatus: undefined,
      osType: undefined,
      keyword: undefined,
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

function clearCopyTimer(): void {
  if (copyResetTimer !== undefined) {
    clearTimeout(copyResetTimer);
    copyResetTimer = undefined;
  }
}

onUnmounted(() => {
  clearCopyTimer();
});

function asDeviceRow(row: unknown): DesktopDeviceVO {
  return row as DesktopDeviceVO;
}

function openDetailDrawer(row: DesktopDeviceVO): void {
  activeDetailId.value = row.id;
  detailDrawerVisible.value = true;
}

function openActionDialog(mode: 'revoke' | 'wipe', row: DesktopDeviceVO): void {
  actionDialogMode.value = mode;
  activeActionDevice.value = row;
  actionDialogVisible.value = true;
}

async function handleCopyDeviceId(row: DesktopDeviceVO): Promise<void> {
  const fingerprint = row.deviceId?.trim();
  if (!fingerprint) {
    return;
  }
  const ok = await copyTextToClipboard(fingerprint);
  clearCopyTimer();
  if (ok) {
    copiedRowId.value = row.id;
    copyLiveMessage.value = `已复制设备指纹 ${fingerprint}`;
    ElMessage.success('已复制设备指纹');
    copyResetTimer = setTimeout(() => {
      copiedRowId.value = '';
      copyLiveMessage.value = '';
      copyResetTimer = undefined;
    }, 2000);
  } else {
    copiedRowId.value = '';
    copyLiveMessage.value = '复制设备指纹失败';
    ElMessage.warning('剪贴板不可用，请打开终端详情手动复制');
  }
}

async function handleTrustRestore(row: DesktopDeviceVO): Promise<void> {
  if (!canTrustDevice.value || !canTrustDeviceStatus(row.trustStatus) || trustingId.value === row.id) {
    return;
  }
  try {
    await ElMessageBox.confirm(
      `确认恢复终端【${row.deviceName || row.deviceId}】（员工 ${row.username}）的信任状态吗？${DESKTOP_DEVICE_TRUST_CONFIRM_TIP}`,
      '恢复终端信任确认',
      {
        type: 'warning',
        confirmButtonText: '确认恢复信任',
        cancelButtonText: '取消',
      },
    );
  } catch {
    return;
  }

  trustingId.value = row.id;
  try {
    await trustDesktopDevice(row.id);
    ElMessage.success(`已恢复终端【${row.deviceName || row.deviceId}】信任，旧密钥已废止`);
    await pagination.refresh();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveContextualErrorMessage(error, '恢复终端信任失败，请稍后重试'));
    }
  } finally {
    trustingId.value = '';
  }
}
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-desktop-devices-page"
    :class="pageContainerClass"
  >
    <span class="sr-only" role="status" aria-live="polite">{{ copyLiveMessage }}</span>

    <AtengTable
      ref="tableRef"
      :pagination="pagination"
      data-testid="desktop-devices-table"
      row-key="id"
      :storage-key="STORAGE_KEY"
      :default-hidden-columns="DEFAULT_HIDDEN_COLUMNS"
      :show-batch-bar="false"
      :auto-height="tableAutoHeight"
      :auto-height-mode="tableAutoHeightMode"
      empty-description="暂无已登记的桌面终端记录"
      search-empty-description="未检索到匹配的桌面终端记录"
    >
      <template #query>
        <AtengQueryForm
          :model="pagination.query"
          :cols="QUERY_COLS_THREE_ITEMS"
          :default-collapsed="false"
          :show-collapse="false"
          :loading-delay="QUERY_FORM_LOADING_DELAY"
        >
          <el-form-item label="信任状态" prop="trustStatus">
            <el-select
              v-model="pagination.query.trustStatus"
              data-testid="desktop-devices-query-status"
              clearable
              placeholder="全部状态"
            >
              <el-option
                v-for="item in DESKTOP_DEVICE_TRUST_STATUS_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="操作系统" prop="osType">
            <el-select
              v-model="pagination.query.osType"
              data-testid="desktop-devices-query-os"
              clearable
              placeholder="全部系统"
            >
              <el-option
                v-for="item in DESKTOP_OS_TYPE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="关键词" prop="keyword">
            <el-input
              v-model="pagination.query.keyword"
              data-testid="desktop-devices-query-keyword"
              clearable
              placeholder="匹配员工账号、设备名称或设备指纹"
            />
          </el-form-item>
        </AtengQueryForm>
      </template>

      <el-table-column prop="id" label="记录 ID" width="176" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">{{ asDeviceRow(row).id }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="userId" label="员工 ID" width="160" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs text-ink-secondary">
            {{ asDeviceRow(row).userId }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="username" label="员工账号" width="124" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="font-mono-data text-xs font-medium text-ink">
            {{ asDeviceRow(row).username }}
          </span>
        </template>
      </el-table-column>

      <el-table-column prop="deviceName" label="设备与系统" min-width="172" show-overflow-tooltip>
        <template #default="{ row }">
          <div class="flex min-w-0 flex-col">
            <span class="truncate text-xs font-medium text-ink">
              {{ asDeviceRow(row).deviceName || '未命名桌面终端' }}
            </span>
            <span class="truncate text-xs text-ink-secondary">
              {{
                formatDeviceOsSummary(
                  asDeviceRow(row).osType,
                  undefined,
                  asDeviceRow(row).arch,
                )
              }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="deviceId"
        label="设备指纹"
        width="176"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <div class="flex min-w-0 items-center gap-1">
            <span
              :data-testid="`desktop-device-fingerprint-${asDeviceRow(row).id}`"
              class="font-mono-data min-w-0 flex-1 truncate text-xs text-ink-secondary"
            >
              {{ asDeviceRow(row).deviceId }}
            </span>
            <el-button
              :data-testid="`desktop-device-copy-btn-${asDeviceRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              class="min-h-6 min-w-6 shrink-0"
              :icon="copiedRowId === asDeviceRow(row).id ? Check : CopyDocument"
              :aria-label="`复制设备指纹 ${asDeviceRow(row).deviceId}`"
              @click="handleCopyDeviceId(asDeviceRow(row))"
            />
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="appVersion" label="客户端版本" width="124" :show-overflow-tooltip="false">
        <template #default="{ row }">
          <div class="flex items-center gap-1.5 whitespace-nowrap">
            <span class="font-mono-data text-xs text-ink">
              {{ asDeviceRow(row).appVersion || '--' }}
            </span>
            <el-tag
              size="small"
              :type="resolveDesktopChannelMeta(asDeviceRow(row).channel).tagType"
              :effect="resolveDesktopChannelMeta(asDeviceRow(row).channel).effect"
            >
              {{ resolveDesktopChannelMeta(asDeviceRow(row).channel).label }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column prop="lastHeartbeatTime" label="最近心跳" width="168">
        <template #default="{ row }">
          <div class="flex min-w-0 flex-col">
            <span class="tabular-nums text-xs text-ink">
              {{ asDeviceRow(row).lastHeartbeatTime || '--' }}
            </span>
            <span class="font-mono-data tabular-nums truncate text-xs text-ink-secondary">
              {{ asDeviceRow(row).lastIp || '--' }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        prop="trustStatus"
        label="信任状态"
        width="112"
        align="center"
        :show-overflow-tooltip="false"
      >
        <template #default="{ row }">
          <el-tag
            :data-testid="`desktop-device-status-tag-${asDeviceRow(row).id}`"
            size="small"
            :type="resolveDesktopTrustStatusMeta(asDeviceRow(row).trustStatus).tagType"
            :effect="resolveDesktopTrustStatusMeta(asDeviceRow(row).trustStatus).effect"
          >
            {{ resolveDesktopTrustStatusMeta(asDeviceRow(row).trustStatus).label }}
          </el-tag>
        </template>
      </el-table-column>

      <el-table-column prop="osVersion" label="系统版本" width="140" show-overflow-tooltip>
        <template #default="{ row }">
          <span class="text-xs text-ink-secondary">{{ asDeviceRow(row).osVersion || '--' }}</span>
        </template>
      </el-table-column>

      <el-table-column prop="revokeReason" label="吊销/擦除原因" min-width="160" show-overflow-tooltip />

      <el-table-column prop="wipedAt" label="擦除回执时间" width="156">
        <template #default="{ row }">
          <span class="tabular-nums text-xs text-ink-secondary">
            {{ asDeviceRow(row).wipedAt || '--' }}
          </span>
        </template>
      </el-table-column>

      <el-table-column label="操作" width="236" fixed="right" align="center">
        <template #default="{ row }">
          <div class="ext-desktop-row-actions inline-flex items-center justify-center gap-2 whitespace-nowrap">
            <el-button
              v-if="canListDevice"
              :data-testid="`desktop-device-detail-btn-${asDeviceRow(row).id}`"
              native-type="button"
              type="primary"
              link
              size="small"
              @click="openDetailDrawer(asDeviceRow(row))"
            >
              详情
            </el-button>
            <el-button
              v-if="canRevokeDevice && canRevokeDeviceStatus(asDeviceRow(row).trustStatus)"
              :data-testid="`desktop-device-revoke-btn-${asDeviceRow(row).id}`"
              native-type="button"
              type="warning"
              link
              size="small"
              @click="openActionDialog('revoke', asDeviceRow(row))"
            >
              仅吊销
            </el-button>
            <el-button
              v-if="canWipeDevice && canWipeDeviceStatus(asDeviceRow(row).trustStatus)"
              :data-testid="`desktop-device-wipe-btn-${asDeviceRow(row).id}`"
              native-type="button"
              type="danger"
              link
              size="small"
              @click="openActionDialog('wipe', asDeviceRow(row))"
            >
              远程擦除
            </el-button>
            <el-button
              v-if="canTrustDevice && canTrustDeviceStatus(asDeviceRow(row).trustStatus)"
              :data-testid="`desktop-device-trust-btn-${asDeviceRow(row).id}`"
              native-type="button"
              type="success"
              link
              size="small"
              :loading="trustingId === asDeviceRow(row).id"
              @click="handleTrustRestore(asDeviceRow(row))"
            >
              恢复信任
            </el-button>
          </div>
        </template>
      </el-table-column>
    </AtengTable>

    <DesktopDeviceActionDialog
      v-model="actionDialogVisible"
      :mode="actionDialogMode"
      :device="activeActionDevice"
      @completed="pagination.refresh"
    />

    <DesktopDeviceDetailDrawer v-model="detailDrawerVisible" :device-id="activeDetailId" />
  </section>
</template>

<style scoped>
.ext-desktop-row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
