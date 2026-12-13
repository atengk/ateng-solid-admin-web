<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { ElEmpty, ElTabPane, ElTabs, type TabPaneName } from 'element-plus';
import { useListTableLayout } from '@/composables/useListTableLayout';
import { useAuthStore } from '@/stores/auth';
import {
  getMessageChannelOptions,
  getMessageTemplateOptions,
  type MessageChannelOptionVO,
  type MessageTemplateOptionVO,
} from '../api/message';
import MessageChannelTab from '../components/MessageChannelTab.vue';
import MessageLogTab from '../components/MessageLogTab.vue';
import MessageSendDrawer from '../components/MessageSendDrawer.vue';
import MessageTemplateTab from '../components/MessageTemplateTab.vue';
import { MESSAGE_PERMS } from '../messageHelper';

/**
 * 多通道消息中心单页三 Tab 控制台（ext/message/index · 菜单 57000）：
 * 统一承载渠道配置、消息模板（含 U29 与权威预览）与发送记录三大治理域，
 * 支持按权限自适应默认页签、按需懒挂载页签、统一发送/试发抽屉联动及 1440px 纯 Flex 满高布局。
 *
 * @author Ateng
 * @since 2026-12-13
 */
defineOptions({ name: 'ExtMessage' });

type MessageTabKey = 'channels' | 'templates' | 'logs';

const authStore = useAuthStore();
const { isStacked, pageContainerClass, tableAutoHeight, tableAutoHeightMode } =
  useListTableLayout();

const canViewList = computed<boolean>(() => authStore.hasPermission(MESSAGE_PERMS.LIST));
const canViewLogs = computed<boolean>(() => authStore.hasPermission(MESSAGE_PERMS.LOG));

const availableTabs = computed<MessageTabKey[]>(() => {
  const tabs: MessageTabKey[] = [];
  if (canViewList.value) {
    tabs.push('channels', 'templates');
  }
  if (canViewLogs.value) {
    tabs.push('logs');
  }
  return tabs;
});

const activeTab = ref<MessageTabKey>('channels');
const visitedTabs = reactive<Set<MessageTabKey>>(new Set());

const channelOptions = ref<MessageChannelOptionVO[]>([]);
const templateOptions = ref<MessageTemplateOptionVO[]>([]);

const sendDrawerVisible = ref<boolean>(false);
const sendInitialTemplateId = ref<string | undefined>(undefined);
const logTabRef = ref<InstanceType<typeof MessageLogTab>>();

function syncActiveTabWithPermissions(): void {
  const allowed = availableTabs.value;
  if (allowed.length === 0) {
    return;
  }
  if (!allowed.includes(activeTab.value)) {
    activeTab.value = allowed[0] ?? 'channels';
  }
  visitedTabs.add(activeTab.value);
}

function handleTabChange(name: TabPaneName): void {
  const key = String(name) as MessageTabKey;
  if (availableTabs.value.includes(key)) {
    visitedTabs.add(key);
  }
}

async function refreshChannelOptions(): Promise<void> {
  if (!canViewList.value) {
    channelOptions.value = [];
    return;
  }
  try {
    channelOptions.value = await getMessageChannelOptions();
  } catch {
    channelOptions.value = [];
  }
}

async function refreshTemplateOptions(): Promise<void> {
  if (!canViewList.value) {
    templateOptions.value = [];
    return;
  }
  try {
    templateOptions.value = await getMessageTemplateOptions();
  } catch {
    templateOptions.value = [];
  }
}

function openSendDrawer(templateId?: string): void {
  sendInitialTemplateId.value = templateId;
  sendDrawerVisible.value = true;
}

async function handleMessageSent(): Promise<void> {
  if (visitedTabs.has('logs') && logTabRef.value) {
    await logTabRef.value.refresh();
  }
}

watch(
  availableTabs,
  () => {
    syncActiveTabWithPermissions();
  },
  { immediate: true },
);

onMounted(() => {
  syncActiveTabWithPermissions();
  if (canViewList.value) {
    void Promise.allSettled([refreshChannelOptions(), refreshTemplateOptions()]);
  }
});
</script>

<template>
  <section data-testid="message-page" :class="pageContainerClass">
    <div
      v-if="availableTabs.length === 0"
      class="flex flex-1 items-center justify-center rounded-[var(--solid-radius-lg)] border border-border bg-surface p-8"
    >
      <el-empty description="当前账号暂无消息中心查询或发送记录权限" />
    </div>

    <el-tabs
      v-else
      v-model="activeTab"
      data-testid="message-tabs"
      class="ext-message-tabs"
      :class="{ 'ext-message-tabs--stacked': isStacked }"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-if="canViewList" name="channels" class="ext-message-tab-pane">
        <template #label>
          <span data-testid="message-tab-channels">渠道配置</span>
        </template>
        <MessageChannelTab
          v-if="visitedTabs.has('channels')"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @channels-changed="refreshChannelOptions"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewList" name="templates" class="ext-message-tab-pane">
        <template #label>
          <span data-testid="message-tab-templates">消息模板</span>
        </template>
        <MessageTemplateTab
          v-if="visitedTabs.has('templates')"
          :channel-options="channelOptions"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @templates-changed="refreshTemplateOptions"
          @open-send="openSendDrawer"
        />
      </el-tab-pane>

      <el-tab-pane v-if="canViewLogs" name="logs" class="ext-message-tab-pane">
        <template #label>
          <span data-testid="message-tab-logs">发送记录</span>
        </template>
        <MessageLogTab
          v-if="visitedTabs.has('logs')"
          ref="logTabRef"
          :table-auto-height="tableAutoHeight"
          :table-auto-height-mode="tableAutoHeightMode"
          @open-send="openSendDrawer()"
        />
      </el-tab-pane>
    </el-tabs>

    <MessageSendDrawer
      v-model="sendDrawerVisible"
      :initial-template-id="sendInitialTemplateId"
      :template-options="templateOptions"
      :channel-options="channelOptions"
      @sent="handleMessageSent"
    />
  </section>
</template>

<style scoped>
.ext-message-tabs {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-message-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
  flex-shrink: 0;
}

.ext-message-tabs :deep(.el-tabs__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
  min-height: 0;
}

.ext-message-tabs :deep(.el-tab-pane) {
  height: 100%;
  min-height: 0;
}

.ext-message-tabs--stacked,
.ext-message-tabs--stacked :deep(.el-tabs__content),
.ext-message-tabs--stacked :deep(.el-tab-pane) {
  flex: 0 0 auto;
  height: auto;
}
</style>
