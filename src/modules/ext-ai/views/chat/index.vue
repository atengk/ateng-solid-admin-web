<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  AtengAiChat,
  AtengChatMessage,
  AtengMarkdownRenderer,
  useAiChat,
  type ChatMessage,
  type CitationItem,
  type ReasoningContent,
} from '@atengk/ai-chat-vue';
import '@atengk/ai-chat-vue/style.css';
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTag,
  ElTooltip,
} from 'element-plus';
import {
  ChatDotRound,
  Check,
  CopyDocument,
  Delete,
  Edit,
  MagicStick,
  Plus,
  RefreshRight,
  Top,
  VideoPause,
} from '@element-plus/icons-vue';
import { runConfirmedAction } from '@/composables/useConfirmAction';
import { useAuthStore } from '@/stores/auth';
import { useTenantStore } from '@/stores/tenant';
import { isGlobalHandledHttpError } from '@/utils/http';
import {
  AI_PERMS,
  formatQuotaLimit,
  mapBackendMessageToChatMessage,
  resolveAiErrorMessage,
} from '../../aiHelper';
import {
  cancelAiChatStream,
  createAiSession,
  deleteAiSession,
  getAiAvailableAssistants,
  getAiModelOptions,
  getAiMyQuotaSummary,
  getAiSessionMessages,
  getAiSessionPage,
  updateAiSession,
  type AiAssistantAvailableVO,
  type AiModelOptionVO,
  type AiQuotaMySummaryVO,
  type AiSessionVO,
} from '../../api/ai';
import AiCitationDrawer from '../../components/AiCitationDrawer.vue';
import {
  AI_CHAT_STREAM_URL,
  createAiAdminStreamClient,
  createAiSseEventHandler,
} from '../../composables/useAiStreamClient';

/**
 * 智能对话工作台（ext/ai/chat/index · 菜单 62100）：
 * 受控接入 `@atengk/ai-chat-vue` 并注入动态请求头 `StreamClient`，会话历史唯一以服务端 REST 为真源；
 * 支持命名 SSE 首帧 `meta` 握手、思考链自动折叠、行内 `[1]` 引用溯源抽屉、跨节点停止取消与末尾重生成，
 * 首期对话输入区不开放本地临时附件上传。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'ExtAiChat' });

const authStore = useAuthStore();
const tenantStore = useTenantStore();

const extensionReady = computed<boolean>(
  () => authStore.hasExtension('ai') && authStore.hasPermission(AI_PERMS.CHAT_USE),
);
const isObserving = computed<boolean>(() => tenantStore.isObservingTenant);
const canChat = computed<boolean>(() => extensionReady.value && !isObserving.value);

const assistants = ref<AiAssistantAvailableVO[]>([]);
const chatModels = ref<AiModelOptionVO[]>([]);
const sessions = ref<AiSessionVO[]>([]);
const quotaSummary = ref<AiQuotaMySummaryVO | null>(null);

const selectedAssistantId = ref<string>('');
const selectedOverrideModelId = ref<string | undefined>(undefined);
const activeSessionId = ref<string>('');
const activeStreamId = ref<string>('');
const activeSessionLoading = ref<boolean>(false);
const sessionsLoading = ref<boolean>(false);
const inputDraft = ref<string>('');
const isComposing = ref<boolean>(false);

const renamingSessionId = ref<string>('');
const renameDraft = ref<string>('');
const isCommittingRename = ref<boolean>(false);
const renameInputRef = ref<InstanceType<typeof ElInput> | InstanceType<typeof ElInput>[] | null>(null);

const citationDrawerVisible = ref<boolean>(false);
const activeCitation = ref<CitationItem | null>(null);
const reasoningExpandedOverrides = ref<Record<string, boolean>>({});
const copiedMessageId = ref<string>('');
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;

const activeAssistant = computed<AiAssistantAvailableVO | null>(
  () => assistants.value.find(item => item.id === selectedAssistantId.value) ?? assistants.value[0] ?? null,
);

const quotaBadgeText = computed<string>(() => {
  const summary = quotaSummary.value;
  if (!summary) {
    return '今日配额加载中';
  }
  const used = Number(summary.userDailyRequestsUsed ?? 0);
  const limit = formatQuotaLimit(summary.userDailyRequestsLimit);
  if (summary.userDailyRequestsLimit === null || summary.userDailyRequestsLimit === undefined) {
    return `今日已用 ${used} 次 · 不限`;
  }
  const total = Number(summary.userDailyRequestsLimit);
  const remaining = Math.max(0, total - used);
  return `今日剩余 ${remaining} / ${limit} 次`;
});

const streamClient = createAiAdminStreamClient({
  onResponseHeaders: headers => {
    if (headers.streamId) {
      activeStreamId.value = headers.streamId;
    }
    if (headers.sessionId && !activeSessionId.value) {
      activeSessionId.value = headers.sessionId;
    }
  },
});

const chat = useAiChat({
  streamUrl: AI_CHAT_STREAM_URL,
  streamClient,
  typewriterSpeed: 12,
  onSseEvent: createAiSseEventHandler({
    onMeta: meta => {
      activeStreamId.value = meta.streamId;
      if (meta.sessionId) {
        activeSessionId.value = meta.sessionId;
      }
    },
  }),
  onFinish: () => {
    activeStreamId.value = '';
    void refreshSessions();
    void refreshQuotaSummary();
  },
  onError: error => {
    activeStreamId.value = '';
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '对话生成失败，请稍后重试'));
    }
    void refreshQuotaSummary();
  },
});

const lastAssistantMessageIndex = computed<number>(() => {
  for (let i = chat.messages.value.length - 1; i >= 0; i -= 1) {
    const msg = chat.messages.value[i];
    if (msg && msg.role === 'assistant') {
      return i;
    }
  }
  return -1;
});

function isReasoningExpanded(messageId: string, reasoning: ReasoningContent): boolean {
  const override = reasoningExpandedOverrides.value[messageId];
  if (override !== undefined) {
    return override;
  }
  return reasoning.isStreaming === true || reasoning.collapsed === false;
}

function toggleReasoning(messageId: string, reasoning: ReasoningContent): void {
  const current = isReasoningExpanded(messageId, reasoning);
  reasoningExpandedOverrides.value = {
    ...reasoningExpandedOverrides.value,
    [messageId]: !current,
  };
}

function formatReasoningTitle(reasoning: ReasoningContent): string {
  if (reasoning.isStreaming) {
    if (reasoning.elapsedMs && reasoning.elapsedMs > 0) {
      return `正在思考中 (${(reasoning.elapsedMs / 1000).toFixed(1)}s)`;
    }
    return '正在思考中...';
  }
  if (reasoning.elapsedMs && reasoning.elapsedMs > 0) {
    return `已深度思考 ${(reasoning.elapsedMs / 1000).toFixed(1)} 秒`;
  }
  return '思考过程';
}

function openCitationDrawer(citation: CitationItem): void {
  activeCitation.value = citation;
  citationDrawerVisible.value = true;
}

async function copyMessageContent(message: ChatMessage): Promise<void> {
  if (!message.content) {
    return;
  }
  try {
    await navigator.clipboard?.writeText(message.content);
    copiedMessageId.value = message.id;
    if (copyResetTimer) {
      clearTimeout(copyResetTimer);
    }
    copyResetTimer = setTimeout(() => {
      copiedMessageId.value = '';
      copyResetTimer = null;
    }, 1800);
  } catch {
    ElMessage.warning('当前环境不支持自动复制，请手动选择文本复制');
  }
}

async function refreshQuotaSummary(): Promise<void> {
  if (!canChat.value) {
    return;
  }
  try {
    quotaSummary.value = await getAiMyQuotaSummary(selectedOverrideModelId.value);
  } catch {
    quotaSummary.value = null;
  }
}

async function refreshSessions(): Promise<void> {
  if (!canChat.value) {
    sessions.value = [];
    return;
  }
  sessionsLoading.value = true;
  try {
    const page = await getAiSessionPage({ current: 1, size: 50 });
    sessions.value = page.records;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载个人会话列表失败'));
    }
  } finally {
    sessionsLoading.value = false;
  }
}

async function loadInitialWorkspace(): Promise<void> {
  if (!canChat.value) {
    return;
  }
  const [asstResult, modelResult] = await Promise.allSettled([
    getAiAvailableAssistants(),
    getAiModelOptions('CHAT'),
  ]);
  if (asstResult.status === 'fulfilled') {
    assistants.value = asstResult.value;
    if (!selectedAssistantId.value && asstResult.value[0]) {
      selectedAssistantId.value = asstResult.value[0].id;
    }
  }
  if (modelResult.status === 'fulfilled') {
    chatModels.value = modelResult.value;
  }
  await Promise.all([refreshSessions(), refreshQuotaSummary()]);
}

async function selectSession(session: AiSessionVO): Promise<void> {
  if (!canChat.value || activeSessionId.value === session.id) {
    renamingSessionId.value = '';
    return;
  }
  renamingSessionId.value = '';
  if (chat.isStreaming.value) {
    await handleStopGeneration();
  }
  activeSessionId.value = session.id;
  selectedAssistantId.value = session.assistantId;
  selectedOverrideModelId.value = session.overrideModelId ?? undefined;
  reasoningExpandedOverrides.value = {};
  activeSessionLoading.value = true;
  try {
    const history = await getAiSessionMessages(session.id);
    chat.messages.value = history.map(mapBackendMessageToChatMessage);
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '加载会话历史消息失败'));
    }
  } finally {
    activeSessionLoading.value = false;
  }
}

async function handleCreateNewSession(): Promise<void> {
  if (!canChat.value) {
    return;
  }
  renamingSessionId.value = '';
  if (chat.isStreaming.value) {
    await handleStopGeneration();
  }
  try {
    const created = await createAiSession({
      assistantId: selectedAssistantId.value || undefined,
      overrideModelId: selectedOverrideModelId.value || null,
    });
    sessions.value = [created, ...sessions.value];
    activeSessionId.value = created.id;
    reasoningExpandedOverrides.value = {};
    chat.clearMessages();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '新建会话失败'));
    }
  }
}

async function handleTogglePin(session: AiSessionVO): Promise<void> {
  try {
    await updateAiSession(session.id, { pinned: !session.pinned });
    await refreshSessions();
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '更新会话置顶状态失败'));
    }
  }
}

function focusRenameInput(): void {
  void nextTick(() => {
    const raw = renameInputRef.value;
    const instance = Array.isArray(raw) ? raw[0] : raw;
    instance?.focus?.();
    instance?.select?.();
  });
}

function startRename(session: AiSessionVO): void {
  renamingSessionId.value = session.id;
  renameDraft.value = session.title;
  focusRenameInput();
}

function cancelRename(): void {
  renamingSessionId.value = '';
  renameDraft.value = '';
}

async function commitRename(session: AiSessionVO): Promise<void> {
  if (isCommittingRename.value || renamingSessionId.value !== session.id) {
    return;
  }
  const nextTitle = renameDraft.value.trim();
  renamingSessionId.value = '';
  if (!nextTitle || nextTitle === session.title) {
    return;
  }
  isCommittingRename.value = true;
  try {
    await updateAiSession(session.id, { title: nextTitle });
    session.title = nextTitle;
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '重命名会话失败'));
    }
  } finally {
    isCommittingRename.value = false;
  }
}

async function handleDeleteSession(session: AiSessionVO): Promise<void> {
  await runConfirmedAction({
    title: '删除对话会话',
    message: `确认删除个人会话「${session.title}」吗？删除后历史消息不可恢复。`,
    confirmButtonText: '确认删除',
    successMessage: '已删除会话',
    errorFallback: '删除会话失败',
    execute: () => deleteAiSession(session.id),
    onSuccess: async () => {
      sessions.value = sessions.value.filter(item => item.id !== session.id);
      if (activeSessionId.value === session.id) {
        activeSessionId.value = '';
        chat.clearMessages();
      }
    },
  });
}

async function handleOverrideModelChange(value?: string): Promise<void> {
  const nextModelId = value || undefined;
  selectedOverrideModelId.value = nextModelId;
  if (activeSessionId.value) {
    try {
      await updateAiSession(
        activeSessionId.value,
        nextModelId
          ? { overrideModelId: nextModelId }
          : { clearOverrideModel: true },
      );
    } catch {
      // 保留前端选择供本次对话覆盖，不阻断交互
    }
  }
  void refreshQuotaSummary();
}

async function handleSendText(rawText?: string): Promise<void> {
  if (!canChat.value || chat.isStreaming.value) {
    return;
  }
  const text = (rawText ?? inputDraft.value).trim();
  if (!text) {
    return;
  }
  inputDraft.value = '';
  await chat.sendMessage(text, {
    extraBody: {
      ...(activeSessionId.value ? { sessionId: activeSessionId.value } : {}),
      ...(selectedAssistantId.value ? { assistantId: selectedAssistantId.value } : {}),
      message: text,
      ...(selectedOverrideModelId.value ? { overrideModelId: selectedOverrideModelId.value } : {}),
    },
  });
}

async function handleStopGeneration(): Promise<void> {
  const streamId = activeStreamId.value;
  activeStreamId.value = '';
  if (streamId) {
    void cancelAiChatStream(streamId).catch(() => {
      // 取消异常不阻断本地断流，由服务端断线兜底结算
    });
  }
  chat.abort();
  await Promise.all([refreshSessions(), refreshQuotaSummary()]);
}

async function handleRegenerate(messageId: string): Promise<void> {
  if (!canChat.value || chat.isStreaming.value || !activeSessionId.value) {
    return;
  }
  await chat.regenerate(messageId, {
    extraBody: {
      sessionId: activeSessionId.value,
      regenerateMessageId: messageId,
      ...(selectedOverrideModelId.value ? { overrideModelId: selectedOverrideModelId.value } : {}),
    },
  });
}

function handleInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    if (isComposing.value || event.isComposing) {
      return;
    }
    event.preventDefault();
    void handleSendText();
  }
}

watch(
  () => tenantStore.activeTenantId,
  (nextTenant, prevTenant) => {
    if (prevTenant !== undefined && nextTenant !== prevTenant) {
      chat.abort();
      activeSessionId.value = '';
      sessions.value = [];
      chat.clearMessages();
      void loadInitialWorkspace();
    }
  },
);

onMounted(() => {
  void loadInitialWorkspace();
});

onBeforeUnmount(() => {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
  chat.abort();
});
</script>

<template>
  <section
    v-if="extensionReady"
    data-testid="ext-ai-chat-page"
    class="ai-chat-shell flex h-full min-h-0 flex-col gap-3"
  >
    <el-alert
      v-if="isObserving"
      type="warning"
      show-icon
      :closable="false"
      title="当前处于跨租户观察视角，严禁浏览或代聊他人个人会话；请先切回平台默认租户。"
    />

    <div
      class="flex min-h-0 flex-1 overflow-hidden rounded-[var(--solid-radius-lg)] border border-border bg-surface shadow-sm"
    >
      <!-- 左侧本人个人会话列表 -->
      <aside
        aria-label="个人对话会话"
        class="flex w-64 shrink-0 flex-col border-r border-border bg-canvas/60"
      >
        <div class="flex flex-col gap-2.5 p-3">
          <div class="flex items-center justify-between px-1">
            <span class="text-xs font-semibold tracking-wide text-ink-secondary">个人会话</span>
            <span v-if="sessions.length > 0" class="tabular-nums text-[11px] text-ink-muted">
              {{ sessions.length }} 条
            </span>
          </div>
          <el-button
            data-testid="ai-chat-new-session-btn"
            type="primary"
            class="w-full"
            :icon="Plus"
            :disabled="!canChat"
            @click="handleCreateNewSession"
          >
            新对话
          </el-button>
        </div>

        <nav
          data-testid="ai-chat-session-list"
          aria-label="历史会话列表"
          class="flex-1 overflow-y-auto px-2 pb-3"
        >
          <el-empty v-if="!sessionsLoading && sessions.length === 0" :image-size="56" description="暂无会话" />
          <ul v-else class="m-0 flex list-none flex-col gap-0.5 p-0">
            <li
              v-for="sess in sessions"
              :key="sess.id"
              class="group relative flex h-9 items-center gap-1 overflow-hidden rounded-[var(--solid-radius-md)] px-2.5 transition-colors"
              :class="
                sess.id === activeSessionId
                  ? 'bg-primary-soft text-brand font-medium'
                  : 'text-ink-regular hover:bg-subtle'
              "
            >
              <span
                v-if="sess.id === activeSessionId"
                class="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r bg-brand"
                aria-hidden="true"
              />
              <template v-if="renamingSessionId === sess.id">
                <el-input
                  ref="renameInputRef"
                  v-model="renameDraft"
                  size="small"
                  maxlength="120"
                  aria-label="会话新标题"
                  @click.stop
                  @keyup.enter="commitRename(sess)"
                  @keyup.esc="cancelRename"
                  @blur="commitRename(sess)"
                />
              </template>
              <template v-else>
                <button
                  type="button"
                  class="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 pr-1 text-left text-[13px] text-inherit"
                  @click="selectSession(sess)"
                >
                  <Top v-if="sess.pinned" class="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                  <ChatDotRound v-else class="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  <span class="truncate">{{ sess.title }}</span>
                </button>
                <div
                  class="pointer-events-none absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5 rounded-[var(--solid-radius-sm)] pl-4 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
                  :class="
                    sess.id === activeSessionId
                      ? 'bg-gradient-to-l from-[var(--solid-primary-soft)] via-[var(--solid-primary-soft)] to-transparent'
                      : 'bg-gradient-to-l from-[var(--solid-bg-subtle)] via-[var(--solid-bg-subtle)] to-transparent'
                  "
                >
                  <button
                    type="button"
                    class="flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-ink-secondary transition-colors hover:bg-surface hover:text-brand"
                    :aria-label="sess.pinned ? '取消置顶会话' : '置顶会话'"
                    @click.stop="handleTogglePin(sess)"
                  >
                    <Top class="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-ink-secondary transition-colors hover:bg-surface hover:text-brand"
                    aria-label="重命名会话"
                    @click.stop="startRename(sess)"
                  >
                    <Edit class="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="flex h-6 w-6 cursor-pointer items-center justify-center rounded border-0 bg-transparent p-0 text-ink-secondary transition-colors hover:bg-surface hover:text-danger"
                    aria-label="删除会话"
                    @click.stop="handleDeleteSession(sess)"
                  >
                    <Delete class="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </template>
            </li>
          </ul>
        </nav>
      </aside>

      <!-- 主对话区 -->
      <main class="flex min-w-0 flex-1 flex-col bg-surface">
        <!-- 顶部助手、模型与实时个人配额工具栏 -->
        <header
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-surface px-5 py-2.5"
        >
          <div class="flex flex-wrap items-center gap-3">
            <div class="flex items-center gap-1.5">
              <label for="ai-chat-assistant-select" class="text-xs text-ink-muted">助手</label>
              <el-select
                id="ai-chat-assistant-select"
                v-model="selectedAssistantId"
                data-testid="ai-chat-assistant-select"
                size="small"
                class="w-40"
                placeholder="选择企业助手"
                :disabled="!canChat || chat.isStreaming.value || Boolean(activeSessionId)"
              >
                <el-option
                  v-for="asst in assistants"
                  :key="asst.id"
                  :label="asst.assistantName"
                  :value="asst.id"
                />
              </el-select>
            </div>

            <div class="h-4 w-px bg-border" aria-hidden="true" />

            <div class="flex items-center gap-1.5">
              <label for="ai-chat-model-override" class="text-xs text-ink-muted">模型</label>
              <el-select
                id="ai-chat-model-override"
                :model-value="selectedOverrideModelId"
                size="small"
                clearable
                class="w-44"
                placeholder="跟随助手默认"
                :disabled="!canChat || chat.isStreaming.value"
                @update:model-value="handleOverrideModelChange"
              >
                <el-option
                  v-for="m in chatModels"
                  :key="m.id"
                  :label="m.modelName"
                  :value="m.id"
                />
              </el-select>
            </div>
          </div>

          <el-tooltip content="个人当日请求次数余额（流结束后实时刷新）" placement="bottom">
            <el-tag
              data-testid="ai-chat-quota-badge"
              size="small"
              type="info"
              effect="plain"
              round
              class="tabular-nums"
            >
              {{ quotaBadgeText }}
            </el-tag>
          </el-tooltip>
        </header>

        <!-- 受控 @atengk/ai-chat-vue 主体 -->
        <div class="min-h-0 flex-1">
          <AtengAiChat
            :messages="chat.messages.value"
            :is-streaming="chat.isStreaming.value"
            :disabled="!canChat || activeSessionLoading"
            :speech-enabled="false"
            :export-enabled="false"
            height="100%"
          >
            <template #messages>
              <div
                data-testid="ai-chat-messages"
                role="log"
                aria-live="polite"
                class="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-5 px-6 py-6"
              >
                <!-- 空态欢迎页 -->
                <div
                  v-if="chat.messages.value.length === 0"
                  class="my-auto flex flex-col items-center gap-6 px-4 py-10 text-center"
                >
                  <div
                    class="flex h-12 w-12 items-center justify-center rounded-2xl border border-brand/20 bg-primary-soft text-brand"
                    aria-hidden="true"
                  >
                    <MagicStick class="h-6 w-6" />
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <h1 class="m-0 text-xl font-semibold tracking-tight text-ink">
                      {{ activeAssistant?.assistantName || '企业智能助手' }}
                    </h1>
                    <p class="m-0 max-w-lg text-sm leading-6 text-ink-secondary">
                      {{
                        activeAssistant?.openingMessage ||
                        '请输入您的问题，支持检索当前租户可见知识库并给出引用溯源。'
                      }}
                    </p>
                  </div>

                  <div
                    v-if="activeAssistant?.suggestedQuestions?.length"
                    class="grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-3"
                  >
                    <button
                      v-for="q in activeAssistant.suggestedQuestions"
                      :key="q"
                      type="button"
                      class="flex cursor-pointer flex-col items-start rounded-xl border border-border bg-canvas/60 px-3.5 py-3 text-left text-[13px] leading-5 text-ink-regular transition-all hover:border-brand/50 hover:bg-primary-soft/50 hover:text-brand"
                      :disabled="!canChat || chat.isStreaming.value"
                      @click="handleSendText(q)"
                    >
                      <span>{{ q }}</span>
                    </button>
                  </div>
                </div>

                <!-- 消息列表 -->
                <template v-else>
                  <AtengChatMessage
                    v-for="(msg, msgIdx) in chat.messages.value"
                    :key="msg.id"
                    :message="msg"
                    :is-last="msgIdx === lastAssistantMessageIndex"
                    :is-streaming="chat.isStreaming.value"
                    :speech-enabled="false"
                    :export-enabled="false"
                    class="group/msg"
                    :class="
                      msg.role === 'user'
                        ? 'ai-chat-msg ai-chat-msg--user'
                        : 'ai-chat-msg ai-chat-msg--assistant'
                    "
                  >
                    <template #avatar="{ role }">
                      <span
                        v-if="role === 'assistant'"
                        class="flex h-full w-full items-center justify-center rounded-full bg-primary-soft text-brand"
                        aria-hidden="true"
                      >
                        <MagicStick class="h-4 w-4" />
                      </span>
                      <span v-else class="text-xs font-medium">我</span>
                    </template>

                    <template #reasoning="{ reasoning }">
                      <div
                        v-if="reasoning.text || reasoning.isStreaming"
                        class="ai-chat-reasoning mb-2.5 overflow-hidden rounded-xl border border-border/80 bg-canvas/70"
                      >
                        <button
                          type="button"
                          :data-testid="`ai-chat-reasoning-toggle-${msg.id}`"
                          :aria-expanded="isReasoningExpanded(msg.id, reasoning)"
                          class="flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-3.5 py-2 text-left text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle/60"
                          @click="toggleReasoning(msg.id, reasoning)"
                        >
                          <span class="flex items-center gap-2">
                            <span
                              v-if="reasoning.isStreaming"
                              class="inline-block h-2 w-2 animate-pulse rounded-full bg-brand"
                              aria-hidden="true"
                            />
                            <MagicStick v-else class="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                            <span>{{ formatReasoningTitle(reasoning) }}</span>
                          </span>
                          <span class="text-[11px] text-ink-muted">
                            {{ isReasoningExpanded(msg.id, reasoning) ? '收起' : '展开' }}
                          </span>
                        </button>
                        <div
                          v-if="isReasoningExpanded(msg.id, reasoning)"
                          class="whitespace-pre-wrap break-words border-t border-border/70 px-3.5 py-2.5 text-xs leading-6 text-ink-secondary"
                        >
                          <span>{{ reasoning.text || '正在推理中...' }}</span>
                          <span
                            v-if="reasoning.isStreaming"
                            class="at-ai-chat__cursor"
                            aria-hidden="true"
                          />
                        </div>
                      </div>
                    </template>

                    <template #content>
                      <div v-if="msg.role === 'user'" class="whitespace-pre-wrap break-words leading-6">
                        {{ msg.content }}
                      </div>
                      <template v-else>
                        <div
                          v-if="msg.status === 'streaming' && !msg.content && !msg.reasoning?.isStreaming"
                          class="flex items-center gap-2 py-1 text-xs text-ink-muted"
                        >
                          <span class="ai-chat-thinking-dots" aria-hidden="true">
                            <span /><span /><span />
                          </span>
                          <span>正在思考并生成回复...</span>
                        </div>
                        <div v-else class="ai-chat-markdown-wrap">
                          <AtengMarkdownRenderer
                            :content="msg.content"
                            :is-streaming="msg.status === 'streaming'"
                          />
                          <span
                            v-if="msg.status === 'streaming'"
                            class="at-ai-chat__cursor"
                            aria-hidden="true"
                          />
                        </div>
                      </template>
                    </template>

                    <template #citations="{ citations }">
                      <div
                        :data-testid="`ai-chat-citations-panel-${msg.id}`"
                        class="mt-2.5 flex flex-wrap items-center gap-1.5"
                      >
                        <span class="text-[11px] font-medium text-ink-muted">参考来源</span>
                        <button
                          v-for="(cite, idx) in citations"
                          :key="`${msg.id}-${cite.index ?? idx}`"
                          type="button"
                          class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-canvas px-2.5 py-0.5 text-xs text-brand transition-colors hover:border-brand/60 hover:bg-primary-soft/60"
                          @click="openCitationDrawer(cite)"
                        >
                          <span class="tabular-nums font-medium">[{{ cite.index ?? idx + 1 }}]</span>
                          <span class="max-w-44 truncate">{{ cite.title || cite.docId }}</span>
                        </button>
                      </div>
                    </template>

                    <template #toolbar>
                      <div
                        v-if="msg.content && msg.status !== 'streaming'"
                        class="mt-1 flex items-center gap-1 transition-opacity"
                        :class="
                          msg.role === 'user'
                            ? 'justify-end opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100'
                            : msgIdx === lastAssistantMessageIndex
                              ? 'opacity-100'
                              : 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100'
                        "
                      >
                        <button
                          type="button"
                          class="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
                          @click="copyMessageContent(msg)"
                        >
                          <Check v-if="copiedMessageId === msg.id" class="h-3.5 w-3.5 text-success" aria-hidden="true" />
                          <CopyDocument v-else class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{{ copiedMessageId === msg.id ? '已复制' : '复制' }}</span>
                        </button>
                        <button
                          v-if="
                            msg.role === 'assistant' &&
                            msgIdx === lastAssistantMessageIndex &&
                            !chat.isStreaming.value &&
                            Boolean(activeSessionId)
                          "
                          type="button"
                          data-testid="ai-chat-regenerate-btn"
                          class="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-subtle hover:text-brand"
                          @click="handleRegenerate(msg.id)"
                        >
                          <RefreshRight class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>重新生成</span>
                        </button>
                      </div>
                    </template>
                  </AtengChatMessage>
                </template>
              </div>
            </template>

            <!-- 首期对话输入区不开放本地临时附件上传 -->
            <template #input>
              <div class="border-t border-border/60 bg-surface px-6 pt-3 pb-4">
                <div class="mx-auto flex w-full max-w-4xl flex-col gap-1.5">
                  <div
                    class="ai-chat-composer flex flex-col rounded-2xl border border-border bg-canvas/50 px-4 pt-3 pb-2.5 transition-all"
                  >
                    <textarea
                      v-model="inputDraft"
                      data-testid="ai-chat-input"
                      rows="2"
                      class="max-h-40 min-h-[44px] w-full resize-none border-0 bg-transparent p-0 text-sm leading-6 text-ink placeholder:text-ink-muted focus:outline-none"
                      aria-label="对话提问输入框"
                      placeholder="请输入您的问题..."
                      :disabled="!canChat || activeSessionLoading"
                      @compositionstart="isComposing = true"
                      @compositionend="isComposing = false"
                      @keydown="handleInputKeydown"
                    />
                    <div class="mt-2 flex items-center justify-between gap-2">
                      <span class="text-[11px] text-ink-muted">
                        Enter 发送 · Shift + Enter 换行
                      </span>
                      <button
                        v-if="chat.isStreaming.value"
                        type="button"
                        data-testid="ai-chat-stop-btn"
                        class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-danger px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                        @click="handleStopGeneration"
                      >
                        <VideoPause class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>停止生成</span>
                      </button>
                      <button
                        v-else
                        type="button"
                        data-testid="ai-chat-send-btn"
                        class="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-0 bg-brand text-white transition-all hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted"
                        aria-label="发送消息"
                        title="发送消息 (Enter)"
                        :disabled="!canChat || activeSessionLoading || !inputDraft.trim()"
                        @click="handleSendText()"
                      >
                        <Top class="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <p class="m-0 text-center text-[11px] text-ink-muted">
                    内容由 AI 模型生成，仅供参考，重要业务结论请结合原文引用核实。
                  </p>
                </div>
              </div>
            </template>
          </AtengAiChat>
        </div>
      </main>
    </div>

    <AiCitationDrawer v-model="citationDrawerVisible" :citation="activeCitation" />
  </section>
</template>

<style scoped>
/* 将底座 ai-chat-vue 变量桥接至自有 Precision Slate & Cobalt 双态令牌 */
.ai-chat-shell {
  --at-chat-primary: var(--solid-primary);
  --at-chat-primary-hover: var(--solid-primary-hover);
  --at-chat-bg: var(--solid-bg-surface);
  --at-chat-surface: var(--solid-bg-subtle);
  --at-chat-border: var(--solid-border);
  --at-chat-text: var(--solid-text-primary);
  --at-chat-text-secondary: var(--solid-text-regular);
  --at-chat-text-muted: var(--solid-text-muted);
  --at-chat-message-bg-user: var(--solid-primary);
  --at-chat-message-text-user: var(--solid-brand-panel-on-primary);
  --at-chat-message-bg-assistant: transparent;
  --at-chat-message-text-assistant: var(--solid-text-primary);
}

.ai-chat-composer:focus-within {
  border-color: var(--solid-primary);
  background-color: var(--solid-bg-surface);
  box-shadow: 0 0 0 3px var(--solid-primary-soft);
}

.ai-chat-composer textarea,
.ai-chat-composer textarea:focus,
.ai-chat-composer textarea:focus-visible {
  border: none;
  outline: none;
  box-shadow: none;
}

/* 彻底消除 AtengChatMessage 容器及宽屏默认边距导致的僵硬感 */
.ai-chat-shell :deep(.at-ai-chat__messages) {
  background-color: var(--solid-bg-surface);
}

.ai-chat-shell :deep(.at-ai-chat__message-wrapper) {
  max-width: 100%;
  gap: 12px;
}

.ai-chat-shell :deep(.at-ai-chat__message-wrapper--user .at-ai-chat__message-body) {
  max-width: 78%;
  align-items: flex-end;
}

.ai-chat-shell :deep(.at-ai-chat__message-wrapper--assistant .at-ai-chat__message-body) {
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

.ai-chat-shell :deep(.at-ai-chat__avatar) {
  width: 30px;
  height: 30px;
  border-color: transparent;
}

.ai-chat-shell :deep(.at-ai-chat__message-wrapper--user .at-ai-chat__bubble) {
  min-width: 48px;
  border-radius: 18px 18px 4px 18px;
  padding: 10px 16px;
  font-size: 14px;
  line-height: 1.6;
  white-space: normal;
  text-align: left;
}

.ai-chat-shell :deep(.at-ai-chat__message-wrapper--assistant .at-ai-chat__bubble) {
  border: none;
  background-color: transparent;
  padding: 2px 0 0;
  font-size: 14px;
  line-height: 1.7;
  white-space: normal;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown) {
  white-space: normal;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html p) {
  margin: 0.45em 0;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html ol),
.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html ul) {
  margin: 0.5em 0;
  padding-left: 1.4em;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html li) {
  margin: 0.45em 0;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html li > p) {
  margin: 0.2em 0;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html > *:first-child) {
  margin-top: 0;
}

.ai-chat-markdown-wrap :deep(.at-ai-chat__markdown-html > *:last-child) {
  margin-bottom: 0;
}

.ai-chat-markdown-wrap :deep(pre) {
  white-space: pre;
}

/* 等待首字时的柔和三点呼吸动效 */
.ai-chat-thinking-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.ai-chat-thinking-dots span {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--solid-primary);
  opacity: 0.4;
  animation: ai-chat-dot-pulse 1.2s ease-in-out infinite;
}

.ai-chat-thinking-dots span:nth-child(2) {
  animation-delay: 0.2s;
}

.ai-chat-thinking-dots span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes ai-chat-dot-pulse {
  0%,
  80%,
  100% {
    opacity: 0.3;
    transform: scale(0.85);
  }
  40% {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
