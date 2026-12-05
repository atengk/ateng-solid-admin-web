import { effectScope, readonly, ref, watch, type EffectScope } from 'vue';
import { ElNotification } from 'element-plus';
import { isAbortError } from '@atengk/core';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { BIZ_TENANT_UNAVAILABLE, HTTP_STATUS_UNAUTHORIZED } from '@/utils/httpError';
import {
  getNoticeUnreadCount,
  getRecentNoticeInbox,
  hideInboxNotice,
  markAllNoticesRead,
  markNoticeRead,
  type NoticeInboxVO,
  type NoticeSseEnvelopeVO,
} from '../api/notice';
import {
  createSseFrameParser,
  NOTICE_POLL_INTERVAL_MS,
  NOTICE_REALTIME_FORBIDDEN_CODE,
  NOTICE_SSE_STREAM_PATH,
  parseNoticeSseEnvelope,
  RECENT_INBOX_LIMIT,
  resolveNoticeTypeMeta,
} from '../noticeHelper';

/**
 * 通知中心模块级会话作用域单例：
 * - 通过 `fetch + ReadableStream` 建立模块级单实例 SSE 连接，严格通过请求头携带 `satoken-admin` 与锁定 `ownerTenantId` 的 `X-Tenant-Id`（严禁 Query 传令牌）；
 * - 忽略 `tenantStore.switching` 瞬态抖动，确保超管跨租户观察期间 SSE 不断连；
 * - 仅在登出、`401`/`101005` 或稳定态 `enabledExtensions` 不含 `"notice"` 时断开；
 * - 未开启实时通道（`111009`）或断线降级时自动启用窗口聚焦与 60s 周期校准未读数。
 *
 * @author Ateng
 * @since 2026-12-05
 */

export type NoticeRealtimeStatus = 'idle' | 'connecting' | 'connected' | 'degraded' | 'disabled';

const RECONNECT_BACKOFF_MS = [3_000, 6_000, 15_000, 30_000, 60_000] as const;

const unreadCount = ref<number>(0);
const recentItems = ref<NoticeInboxVO[]>([]);
const recentLoading = ref<boolean>(false);
const connectionStatus = ref<NoticeRealtimeStatus>('idle');
const lastIncomingEnvelope = ref<NoticeSseEnvelopeVO | null>(null);

let watcherScope: EffectScope | null = null;
let activeSessionKey: string | null = null;
let abortController: AbortController | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let focusListenersBound = false;
let realtimeForbiddenByServer = false;
let terminalAuthStopped = false;
let reconnectAttempt = 0;
let unreadSyncInFlight: Promise<number> | null = null;

function buildSseStreamUrl(): string {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  return `${baseUrl}${NOTICE_SSE_STREAM_PATH}`;
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function stopFallbackPolling(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (focusListenersBound && typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.removeEventListener('focus', handleFocusOrVisibleSync);
    document.removeEventListener('visibilitychange', handleVisibilityChangeSync);
    focusListenersBound = false;
  }
}

function abortActiveStream(): void {
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
}

function stopStreamAndTimers(): void {
  clearReconnectTimer();
  stopFallbackPolling();
  abortActiveStream();
}

function teardownSessionState(): void {
  stopStreamAndTimers();
  activeSessionKey = null;
  realtimeForbiddenByServer = false;
  terminalAuthStopped = false;
  reconnectAttempt = 0;
  unreadCount.value = 0;
  recentItems.value = [];
  recentLoading.value = false;
  lastIncomingEnvelope.value = null;
  connectionStatus.value = 'idle';
}

function handleFocusOrVisibleSync(): void {
  if (!activeSessionKey || terminalAuthStopped) {
    return;
  }
  if (connectionStatus.value === 'degraded' || connectionStatus.value === 'disabled') {
    void refreshUnreadCount();
  }
}

function handleVisibilityChangeSync(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    handleFocusOrVisibleSync();
  }
}

function ensureFallbackPolling(mode: 'degraded' | 'disabled'): void {
  connectionStatus.value = mode;
  if (
    !focusListenersBound &&
    typeof window !== 'undefined' &&
    typeof document !== 'undefined'
  ) {
    window.addEventListener('focus', handleFocusOrVisibleSync);
    document.addEventListener('visibilitychange', handleVisibilityChangeSync);
    focusListenersBound = true;
  }
  if (pollTimer === null) {
    pollTimer = setInterval(() => {
      void refreshUnreadCount();
    }, NOTICE_POLL_INTERVAL_MS);
  }
}

function scheduleReconnect(token: string, ownerTenantId: string, sessionKey: string): void {
  if (
    reconnectTimer !== null ||
    terminalAuthStopped ||
    realtimeForbiddenByServer ||
    activeSessionKey !== sessionKey
  ) {
    return;
  }
  const delay =
    RECONNECT_BACKOFF_MS[Math.min(reconnectAttempt, RECONNECT_BACKOFF_MS.length - 1)] ?? 60_000;
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (activeSessionKey === sessionKey && !terminalAuthStopped && !realtimeForbiddenByServer) {
      void connectSseStream(token, ownerTenantId, sessionKey);
    }
  }, delay);
}

function emitIncomingNoticeToast(envelope: NoticeSseEnvelopeVO): void {
  const typeLabel = resolveNoticeTypeMeta(envelope.noticeType).label;
  ElNotification({
    title: `新${typeLabel}`,
    message: envelope.title,
    type: envelope.level === 'URGENT' ? 'warning' : 'info',
    duration: 4_500,
    dangerouslyUseHTMLString: false,
  });
}

function handleIncomingEnvelope(envelope: NoticeSseEnvelopeVO): void {
  lastIncomingEnvelope.value = envelope;
  unreadCount.value += 1;
  emitIncomingNoticeToast(envelope);
  void refreshUnreadCount();
  if (recentItems.value.length > 0) {
    void refreshRecentNotices();
  }
}

async function resolveErrorPayloadCode(response: Response): Promise<number | null> {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (!contentType.includes('application/json') && !contentType.includes('text/plain')) {
    return null;
  }
  try {
    const text = await response.text();
    if (!text.trim()) {
      return null;
    }
    const parsed = JSON.parse(text) as { code?: unknown } | null;
    return parsed && typeof parsed.code === 'number' ? parsed.code : null;
  } catch {
    return null;
  }
}

async function connectSseStream(
  token: string,
  ownerTenantId: string,
  sessionKey: string,
): Promise<void> {
  if (
    !token ||
    terminalAuthStopped ||
    realtimeForbiddenByServer ||
    activeSessionKey !== sessionKey ||
    typeof fetch !== 'function'
  ) {
    return;
  }

  clearReconnectTimer();
  abortActiveStream();

  const controller = new AbortController();
  abortController = controller;
  connectionStatus.value = 'connecting';

  try {
    const response = await fetch(buildSseStreamUrl(), {
      method: 'GET',
      headers: {
        'satoken-admin': token,
        'X-Tenant-Id': ownerTenantId,
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });

    if (controller.signal.aborted || activeSessionKey !== sessionKey) {
      return;
    }

    if (response.status === HTTP_STATUS_UNAUTHORIZED) {
      terminalAuthStopped = true;
      stopStreamAndTimers();
      connectionStatus.value = 'idle';
      return;
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!response.ok || !contentType.includes('text/event-stream')) {
      const bizCode = await resolveErrorPayloadCode(response);
      if (controller.signal.aborted || activeSessionKey !== sessionKey) {
        return;
      }
      if (bizCode === HTTP_STATUS_UNAUTHORIZED || bizCode === BIZ_TENANT_UNAVAILABLE) {
        terminalAuthStopped = true;
        stopStreamAndTimers();
        connectionStatus.value = 'idle';
        return;
      }
      if (bizCode === NOTICE_REALTIME_FORBIDDEN_CODE || response.status === 403) {
        realtimeForbiddenByServer = true;
        ensureFallbackPolling('disabled');
        return;
      }
      ensureFallbackPolling('degraded');
      scheduleReconnect(token, ownerTenantId, sessionKey);
      return;
    }

    connectionStatus.value = 'connected';
    reconnectAttempt = 0;
    stopFallbackPolling();

    const reader = response.body?.getReader();
    if (!reader) {
      ensureFallbackPolling('degraded');
      scheduleReconnect(token, ownerTenantId, sessionKey);
      return;
    }

    const decoder = new TextDecoder('utf-8');
    const parser = createSseFrameParser(frame => {
      if (frame.event !== 'notice') {
        return;
      }
      const envelope = parseNoticeSseEnvelope(frame.data);
      if (envelope) {
        handleIncomingEnvelope(envelope);
      }
    });

    while (true) {
      const { value, done } = await reader.read();
      if (controller.signal.aborted || activeSessionKey !== sessionKey) {
        break;
      }
      if (done) {
        parser.flush();
        break;
      }
      if (value) {
        parser.feed(decoder.decode(value, { stream: true }));
      }
    }

    if (!controller.signal.aborted && activeSessionKey === sessionKey && !terminalAuthStopped) {
      ensureFallbackPolling('degraded');
      scheduleReconnect(token, ownerTenantId, sessionKey);
    }
  } catch (error) {
    if (isAbortError(error) || controller.signal.aborted || activeSessionKey !== sessionKey) {
      return;
    }
    ensureFallbackPolling('degraded');
    scheduleReconnect(token, ownerTenantId, sessionKey);
  } finally {
    if (abortController === controller) {
      abortController = null;
    }
  }
}

/**
 * 主动拉取登录人归属租户下的最新未读数并同步更新铃铛角标。
 *
 * @returns 最新未读总数
 */
export async function refreshUnreadCount(): Promise<number> {
  if (!activeSessionKey || terminalAuthStopped) {
    return unreadCount.value;
  }
  if (unreadSyncInFlight) {
    return unreadSyncInFlight;
  }
  const task = getNoticeUnreadCount()
    .then(count => {
      if (activeSessionKey && !terminalAuthStopped) {
        unreadCount.value = count;
      }
      return count;
    })
    .catch(() => unreadCount.value)
    .finally(() => {
      if (unreadSyncInFlight === task) {
        unreadSyncInFlight = null;
      }
    });
  unreadSyncInFlight = task;
  return task;
}

/**
 * 拉取最近 8 条通知列表供顶栏铃铛抽屉展示。
 *
 * @param limit 返回上限，默认 8 条
 * @returns 最近可见通知列表
 */
export async function refreshRecentNotices(limit = RECENT_INBOX_LIMIT): Promise<NoticeInboxVO[]> {
  if (!activeSessionKey || terminalAuthStopped) {
    return [];
  }
  recentLoading.value = true;
  try {
    const items = await getRecentNoticeInbox(limit);
    if (activeSessionKey && !terminalAuthStopped) {
      recentItems.value = items;
    }
    return items;
  } catch {
    return recentItems.value;
  } finally {
    recentLoading.value = false;
  }
}

/**
 * 将单条通知同步标记为已读并刷新角标（幂等）。
 *
 * @param id 通知主键
 */
export async function markOneNoticeRead(id: string): Promise<void> {
  await markNoticeRead(id);
  applyLocalNoticeRead(id);
  await refreshUnreadCount();
}

/**
 * 在详情自动已读或单条标为已读后，同步刷新内存最近列表与角标计数。
 *
 * @param id 已读通知主键
 */
export function applyLocalNoticeRead(id: string): void {
  const target = recentItems.value.find(item => item.id === id);
  if (target && target.isRead === 0) {
    unreadCount.value = Math.max(0, unreadCount.value - 1);
  }
  recentItems.value = recentItems.value.map(item =>
    item.id === id ? { ...item, isRead: 1 } : item,
  );
}

/**
 * 一键全部已读并收敛铃铛角标与最近列表状态。
 */
export async function markAllInboxNoticesRead(): Promise<void> {
  await markAllNoticesRead();
  unreadCount.value = 0;
  recentItems.value = recentItems.value.map(item => ({ ...item, isRead: 1 }));
}

/**
 * 从个人收件箱隐藏移除指定通知（不伪造已读，并校准未读计数）。
 *
 * @param id 通知主键
 */
export async function hideOneInboxNotice(id: string): Promise<void> {
  const target = recentItems.value.find(item => item.id === id);
  await hideInboxNotice(id);
  if (target && target.isRead === 0) {
    unreadCount.value = Math.max(0, unreadCount.value - 1);
  }
  recentItems.value = recentItems.value.filter(item => item.id !== id);
  await refreshUnreadCount();
}

function ensureSessionWatcher(): void {
  if (watcherScope) {
    return;
  }
  const authStore = useAuthStore();
  const permissionStore = usePermissionStore();
  const tenantStore = useTenantStore();

  watcherScope = effectScope(true);
  watcherScope.run(() => {
    watch(
      () => ({
        authenticated: authStore.isAuthenticated,
        initialized: authStore.isInitialized,
        switching: tenantStore.switching,
        routesLoaded: permissionStore.routesLoaded,
        hasMenus: permissionStore.hasAccessibleMenus,
        hasNotice: authStore.hasExtension('notice'),
        token: authStore.token,
        ownerTenantId: tenantStore.ownerTenantId,
      }),
      state => {
        if (!state.authenticated || !state.token) {
          teardownSessionState();
          return;
        }
        // 超管切换工作租户期间的瞬态 switching=true 严禁打断 SSE 或清空个人未读状态
        if (state.switching) {
          return;
        }
        if (!state.initialized || !state.routesLoaded) {
          return;
        }
        if (!state.hasMenus || !state.hasNotice) {
          teardownSessionState();
          return;
        }

        const nextKey = `${state.token}::${state.ownerTenantId}`;
        if (activeSessionKey !== nextKey) {
          stopStreamAndTimers();
          activeSessionKey = nextKey;
          realtimeForbiddenByServer = false;
          terminalAuthStopped = false;
          reconnectAttempt = 0;
          unreadCount.value = 0;
          recentItems.value = [];
          void refreshUnreadCount();
          void connectSseStream(state.token, state.ownerTenantId, nextKey);
          return;
        }

        if (
          connectionStatus.value === 'idle' &&
          !terminalAuthStopped &&
          !realtimeForbiddenByServer
        ) {
          void connectSseStream(state.token, state.ownerTenantId, nextKey);
        }
      },
      { immediate: true },
    );
  });
}

/**
 * 订阅模块级通知中心共享状态与操作句柄（挂载组件销毁不会切断后台会话 SSE 单例）。
 *
 * @returns 只读响应式状态与操作方法
 */
export function useNoticeCenter() {
  ensureSessionWatcher();
  return {
    unreadCount: readonly(unreadCount),
    recentItems: readonly(recentItems),
    recentLoading: readonly(recentLoading),
    connectionStatus: readonly(connectionStatus),
    lastIncomingEnvelope: readonly(lastIncomingEnvelope),
    refreshUnreadCount,
    refreshRecentNotices,
    markOneNoticeRead,
    applyLocalNoticeRead,
    markAllInboxNoticesRead,
    hideOneInboxNotice,
  };
}

/**
 * 仅用于 Vitest 单元测试隔离：彻底停止监控作用域、流连接与定时器并清空内存状态。
 */
export function resetNoticeCenterForTest(): void {
  if (watcherScope) {
    watcherScope.stop();
    watcherScope = null;
  }
  unreadSyncInFlight = null;
  teardownSessionState();
}
