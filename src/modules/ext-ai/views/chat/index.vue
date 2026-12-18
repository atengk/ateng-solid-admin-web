<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
  CopyDocument,
  Delete,
  Edit,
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
    return;
  }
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

function startRename(session: AiSessionVO): void {
  renamingSessionId.value = session.id;
  renameDraft.value = session.title;
}

async function commitRename(session: AiSessionVO): Promise<void> {
  const nextTitle = renameDraft.value.trim();
  if (!nextTitle) {
    renamingSessionId.value = '';
    return;
  }
  try {
    await updateAiSession(session.id, { title: nextTitle });
    session.title = nextTitle;
    renamingSessionId.value = '';
  } catch (error) {
    if (!isGlobalHandledHttpError(error)) {
      ElMessage.error(resolveAiErrorMessage(error, '重命名会话失败'));
    }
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
    class="flex h-full min-h-0 flex-col gap-3"
  >
    <el-alert
      v-if="isObserving"
      type="warning"
      show-icon
      :closable="false"
      title="当前处于跨租户观察视角，严禁浏览或代聊他人个人会话；请先切回平台默认租户。"
    />

    <div
      class="flex min-h-0 flex-1 overflow-hidden rounded-[var(--solid-radius-lg)] border border-border bg-surface"
    >
      <!-- 左侧本人个人会话列表 -->
      <aside
        aria-label="个人对话会话"
        class="flex w-64 shrink-0 flex-col border-r border-border bg-canvas/40"
      >
        <div class="flex items-center justify-between border-b border-border p-3">
          <span class="text-sm font-medium text-ink">个人会话</span>
          <el-button
            data-testid="ai-chat-new-session-btn"
            type="primary"
            size="small"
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
          class="flex-1 overflow-y-auto p-2"
        >
          <el-empty v-if="!sessionsLoading && sessions.length === 0" :image-size="56" description="暂无会话" />
          <ul v-else class="m-0 flex list-none flex-col gap-1 p-0">
            <li
              v-for="sess in sessions"
              :key="sess.id"
              class="group flex items-center gap-1 rounded-[var(--solid-radius-md)] px-2 py-2 transition-colors"
              :class="
                sess.id === activeSessionId
                  ? 'bg-primary-soft text-brand'
                  : 'text-ink-regular hover:bg-subtle'
              "
            >
              <template v-if="renamingSessionId === sess.id">
                <el-input
                  v-model="renameDraft"
                  size="small"
                  maxlength="120"
                  aria-label="会话新标题"
                  @keyup.enter="commitRename(sess)"
                  @blur="commitRename(sess)"
                />
              </template>
              <template v-else>
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-1.5 border-0 bg-transparent p-0 text-left text-xs text-inherit cursor-pointer"
                  @click="selectSession(sess)"
                >
                  <Top v-if="sess.pinned" class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <ChatDotRound v-else class="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  <span class="truncate">{{ sess.title }}</span>
                </button>
                <div class="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    class="rounded border-0 bg-transparent p-1 text-ink-secondary hover:text-brand cursor-pointer"
                    :aria-label="sess.pinned ? '取消置顶会话' : '置顶会话'"
                    @click.stop="handleTogglePin(sess)"
                  >
                    <Top class="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="rounded border-0 bg-transparent p-1 text-ink-secondary hover:text-brand cursor-pointer"
                    aria-label="重命名会话"
                    @click.stop="startRename(sess)"
                  >
                    <Edit class="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="rounded border-0 bg-transparent p-1 text-ink-secondary hover:text-danger cursor-pointer"
                    aria-label="删除会话"
                    @click.stop="handleDeleteSession(sess)"
                  >
                    <Delete class="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </template>
            </li>
          </ul>
        </nav>
      </aside>

      <!-- 主对话区 -->
      <main class="flex min-w-0 flex-1 flex-col">
        <!-- 顶部助手、模型与实时个人配额工具栏 -->
        <header
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5"
        >
          <div class="flex flex-wrap items-center gap-2">
            <label for="ai-chat-assistant-select" class="text-xs text-ink-secondary">助手</label>
            <el-select
              id="ai-chat-assistant-select"
              v-model="selectedAssistantId"
              data-testid="ai-chat-assistant-select"
              size="small"
              class="w-44"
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

            <label for="ai-chat-model-override" class="text-xs text-ink-secondary">模型</label>
            <el-select
              id="ai-chat-model-override"
              :model-value="selectedOverrideModelId"
              size="small"
              clearable
              class="w-48"
              placeholder="跟随助手默认模型"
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

          <el-tooltip content="个人当日请求次数余额（流结束后实时刷新）" placement="bottom">
            <el-tag
              data-testid="ai-chat-quota-badge"
              size="small"
              type="info"
              effect="plain"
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
                class="flex min-h-full flex-col gap-3 p-4"
              >
                <div
                  v-if="chat.messages.value.length === 0"
                  class="my-auto flex flex-col items-center gap-4 px-4 py-8 text-center"
                >
                  <div class="flex flex-col gap-1">
                    <h1 class="m-0 text-base font-semibold text-ink">
                      {{ activeAssistant?.assistantName || '企业智能助手' }}
                    </h1>
                    <p class="m-0 max-w-xl text-sm text-ink-secondary">
                      {{
                        activeAssistant?.openingMessage ||
                        '请输入您的问题，支持检索当前租户可见知识库并给出引用溯源。'
                      }}
                    </p>
                  </div>

                  <div
                    v-if="activeAssistant?.suggestedQuestions?.length"
                    class="flex max-w-2xl flex-wrap justify-center gap-2"
                  >
                    <button
                      v-for="q in activeAssistant.suggestedQuestions"
                      :key="q"
                      type="button"
                      class="rounded-[var(--solid-radius-pill)] border border-border bg-canvas px-3 py-1.5 text-xs text-ink-regular transition-colors hover:border-brand hover:text-brand cursor-pointer"
                      :disabled="!canChat || chat.isStreaming.value"
                      @click="handleSendText(q)"
                    >
                      {{ q }}
                    </button>
                  </div>
                </div>

                <template v-else>
                  <AtengChatMessage
                    v-for="(msg, msgIdx) in chat.messages.value"
                    :key="msg.id"
                    :message="msg"
                    :is-last="msgIdx === lastAssistantMessageIndex"
                    :is-streaming="chat.isStreaming.value"
                    :speech-enabled="false"
                    :export-enabled="false"
                  >
                    <template #reasoning="{ reasoning }">
                      <div
                        v-if="reasoning.text || reasoning.isStreaming"
                        class="mb-2 rounded-[var(--solid-radius-md)] border border-border bg-canvas/70"
                      >
                        <button
                          type="button"
                          :data-testid="`ai-chat-reasoning-toggle-${msg.id}`"
                          :aria-expanded="isReasoningExpanded(msg.id, reasoning)"
                          class="flex w-full items-center justify-between border-0 bg-transparent px-3 py-2 text-left text-xs font-medium text-ink-secondary cursor-pointer"
                          @click="toggleReasoning(msg.id, reasoning)"
                        >
                          <span>{{ formatReasoningTitle(reasoning) }}</span>
                          <span>{{ isReasoningExpanded(msg.id, reasoning) ? '收起' : '展开' }}</span>
                        </button>
                        <div
                          v-if="isReasoningExpanded(msg.id, reasoning)"
                          class="whitespace-pre-wrap break-words border-t border-border px-3 py-2 text-xs leading-5 text-ink-secondary"
                        >
                          {{ reasoning.text || '正在推理中...' }}
                        </div>
                      </div>
                    </template>

                    <template #content>
                      <AtengMarkdownRenderer
                        :content="msg.content"
                        :is-streaming="msg.status === 'streaming'"
                      />
                    </template>

                    <template #citations="{ citations }">
                      <div
                        :data-testid="`ai-chat-citations-panel-${msg.id}`"
                        class="mt-2 flex flex-wrap items-center gap-1.5"
                      >
                        <span class="text-xs text-ink-secondary">参考来源：</span>
                        <button
                          v-for="(cite, idx) in citations"
                          :key="`${msg.id}-${cite.index ?? idx}`"
                          type="button"
                          class="inline-flex items-center gap-1 rounded-[var(--solid-radius-sm)] border border-border bg-subtle px-2 py-0.5 text-xs text-brand hover:border-brand cursor-pointer"
                          @click="openCitationDrawer(cite)"
                        >
                          <span class="tabular-nums">[{{ cite.index ?? idx + 1 }}]</span>
                          <span class="max-w-40 truncate">{{ cite.title || cite.docId }}</span>
                        </button>
                      </div>
                    </template>

                    <template #toolbar>
                      <div v-if="msg.content" class="mt-1.5 flex items-center gap-2">
                        <button
                          type="button"
                          class="inline-flex items-center gap-1 rounded border-0 bg-transparent px-1.5 py-0.5 text-xs text-ink-secondary hover:text-brand cursor-pointer"
                          @click="copyMessageContent(msg)"
                        >
                          <CopyDocument class="h-3.5 w-3.5" aria-hidden="true" />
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
                          class="inline-flex items-center gap-1 rounded border-0 bg-transparent px-1.5 py-0.5 text-xs text-ink-secondary hover:text-brand cursor-pointer"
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
              <div class="border-t border-border bg-surface p-3">
                <div class="flex items-end gap-2">
                  <textarea
                    v-model="inputDraft"
                    data-testid="ai-chat-input"
                    rows="2"
                    class="min-h-[52px] max-h-36 flex-1 resize-y rounded-[var(--solid-radius-md)] border border-border bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                    aria-label="对话提问输入框"
                    placeholder="请输入您的问题（Enter 发送，Shift+Enter 换行）"
                    :disabled="!canChat || activeSessionLoading"
                    @compositionstart="isComposing = true"
                    @compositionend="isComposing = false"
                    @keydown="handleInputKeydown"
                  />
                  <el-button
                    v-if="chat.isStreaming.value"
                    data-testid="ai-chat-stop-btn"
                    type="danger"
                    :icon="VideoPause"
                    @click="handleStopGeneration"
                  >
                    停止生成
                  </el-button>
                  <el-button
                    v-else
                    data-testid="ai-chat-send-btn"
                    type="primary"
                    :disabled="!canChat || activeSessionLoading || !inputDraft.trim()"
                    @click="handleSendText()"
                  >
                    发送
                  </el-button>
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

<style scoped></style>
