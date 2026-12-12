import { onScopeDispose, readonly, ref } from 'vue';
import type { WebSocketConnectContext } from '@atengk/core';
import { useEventListener, useWebSocket } from '@atengk/vue';
import type {
  ScreenMetricsFramePayload,
  ScreenOfflineFramePayload,
  ScreenPublishedFramePayload,
  ScreenSnapshotVO,
  ScreenWidgetMetricResultVO,
  ScreenWsTicketVO,
} from '../api/types';
import {
  extractErrorCode,
  isScreenUnavailableCode,
  resolveScreenUnavailableMessage,
  resolveWebSocketUrl,
  SCREEN_ERROR_CODES,
  WS_CLOSE_KICKED_OUT,
} from '../screenHelper';

/**
 * 大屏运行态与公开投屏实时传输协调状态机：
 * - 首帧批量快照秒开；
 * - 按 realtimeEnabled 自动协商 WS（受管通道 $subscribe + 批刷 + 心跳 + 抖动退避重连）或可见性控制轮询；
 * - 断线重连期自动切入受 document.visibilitychange 控制的降级轮询；
 * - 收到 4002 踢断或 screen:offline / 不可用状态码立即终止重连并切入停播态。
 *
 * @author Ateng
 * @since 2026-12-12
 */

export type ScreenLiveConnectionState =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'polling'
  | 'reconnecting'
  | 'stopped'
  | 'unavailable';

export interface ScreenLiveStreamStartConfig {
  groupId: string;
  realtimeEnabled: boolean;
  wsPath: string;
  pollIntervalMs: number;
  initialWsTicket?: string | null;
  fetchSnapshot: () => Promise<ScreenSnapshotVO>;
  issueWsTicket: () => Promise<ScreenWsTicketVO>;
  onPublished?: (payload: ScreenPublishedFramePayload) => void | Promise<void>;
}

export interface UseScreenLiveStreamOptions {
  /** 可选自定义 WebSocket 构造工厂（仅供测试环境桩化传输边界）。 */
  webSocketFactory?: (url: string, protocols?: string | string[]) => WebSocket;
}

function isPageVisible(): boolean {
  if (typeof document === 'undefined') {
    return true;
  }
  return document.visibilityState !== 'hidden';
}

/**
 * 创建大屏运行态与公开投屏复用的 WS + 可见性降级轮询状态机。
 */
export function useScreenLiveStream(options: UseScreenLiveStreamOptions = {}) {
  const connectionState = ref<ScreenLiveConnectionState>('idle');
  const unavailableCode = ref<number | null>(null);
  const unavailableMessage = ref<string>('');
  const metricsByWidgetKey = ref<Record<string, ScreenWidgetMetricResultVO>>({});
  const snapshotLoaded = ref<boolean>(false);
  const lastUpdatedAt = ref<string>('');

  let activeConfig: ScreenLiveStreamStartConfig | null = null;
  let pendingInitialTicket: string | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeChannelFn: (() => void) | null = null;
  let sessionGeneration = 0;

  function isUnavailableState(): boolean {
    return connectionState.value === 'unavailable';
  }

  function clearPollTimer(): void {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function releaseChannelSubscription(): void {
    if (unsubscribeChannelFn) {
      try {
        unsubscribeChannelFn();
      } catch {
        // 忽略退订期间连接已断开引发的清理异常
      }
      unsubscribeChannelFn = null;
    }
  }

  function applyMetricItems(
    items: readonly ScreenWidgetMetricResultVO[],
    fallbackTime?: string,
  ): void {
    if (!Array.isArray(items) || items.length === 0) {
      return;
    }
    const nextMap: Record<string, ScreenWidgetMetricResultVO> = { ...metricsByWidgetKey.value };
    let latestTime = fallbackTime ?? '';
    for (const item of items) {
      if (!item?.widgetKey) {
        continue;
      }
      nextMap[item.widgetKey] = item;
      if (item.sampledAt) {
        latestTime = item.sampledAt;
      }
    }
    metricsByWidgetKey.value = nextMap;
    if (latestTime) {
      lastUpdatedAt.value = latestTime;
    }
  }

  function markUnavailable(code?: number, message?: string): void {
    sessionGeneration += 1;
    clearPollTimer();
    releaseChannelSubscription();
    pendingInitialTicket = null;
    activeConfig = null;
    ws.close(1000, 'unavailable');
    unavailableCode.value = code ?? null;
    unavailableMessage.value = resolveScreenUnavailableMessage(code, message);
    connectionState.value = 'unavailable';
  }

  function handleTransportError(error: unknown): boolean {
    const code = extractErrorCode(error);
    if (isScreenUnavailableCode(code)) {
      const msg = error instanceof Error ? error.message : undefined;
      markUnavailable(code, msg);
      return true;
    }
    return false;
  }

  async function refreshSnapshot(): Promise<boolean> {
    if (!activeConfig || connectionState.value === 'unavailable' || connectionState.value === 'stopped') {
      return false;
    }
    const expectedGen = sessionGeneration;
    try {
      const snapshot = await activeConfig.fetchSnapshot();
      if (expectedGen !== sessionGeneration) {
        return false;
      }
      applyMetricItems(snapshot.items, snapshot.sampledAt);
      snapshotLoaded.value = true;
      return true;
    } catch (error) {
      if (expectedGen === sessionGeneration) {
        handleTransportError(error);
      }
      return false;
    }
  }

  function syncPollingSchedule(): void {
    clearPollTimer();
    if (!activeConfig) {
      return;
    }
    if (connectionState.value !== 'polling' && connectionState.value !== 'reconnecting') {
      return;
    }
    if (!isPageVisible()) {
      return;
    }
    pollTimer = setInterval(() => {
      if (isPageVisible()) {
        void refreshSnapshot();
      }
    }, Math.max(1000, activeConfig.pollIntervalMs));
  }

  const ws = useWebSocket<unknown>(
    async (_context?: WebSocketConnectContext) => {
      if (!activeConfig || connectionState.value === 'unavailable' || connectionState.value === 'stopped') {
        throw new Error('大屏实时会话已终止');
      }
      if (pendingInitialTicket) {
        const ticket = pendingInitialTicket;
        pendingInitialTicket = null;
        return resolveWebSocketUrl(activeConfig.wsPath, ticket);
      }
      try {
        const issued = await activeConfig.issueWsTicket();
        return resolveWebSocketUrl(issued.wsPath || activeConfig.wsPath, issued.ticket);
      } catch (error) {
        const code = extractErrorCode(error);
        if (code === SCREEN_ERROR_CODES.REALTIME_DISABLED) {
          ws.close(1000, 'realtime_disabled');
          connectionState.value = 'polling';
          syncPollingSchedule();
          throw error;
        }
        if (isScreenUnavailableCode(code)) {
          handleTransportError(error);
        }
        throw error;
      }
    },
    {
      autoConnect: false,
      authManager: null,
      tenantManager: null,
      eventField: ['event', 'type'],
      batching: true,
      heartbeat: {
        enabled: true,
        interval: 25_000,
        timeout: 8_000,
        pingMessage: 'ping',
        pongMessage: data =>
          data === 'pong' ||
          (typeof data === 'object' &&
            data !== null &&
            ((data as Record<string, unknown>).event === 'pong' ||
              (data as Record<string, unknown>).type === 'pong')),
      },
      reconnect: {
        enabled: true,
        baseDelay: 1_500,
        maxDelay: 15_000,
        factor: 2,
        jitterRatio: 0.3,
      },
      subscription: {
        subscribeOnOpen: true,
        resubscribeOnReconnect: true,
        buildSubscribe: channel => ({
          id: `sub-${Date.now().toString(36)}`,
          event: '$subscribe',
          data: { groupId: channel },
        }),
        buildUnsubscribe: channel => ({
          id: `unsub-${Date.now().toString(36)}`,
          event: '$unsubscribe',
          data: { groupId: channel },
        }),
      },
      webSocketFactory: options.webSocketFactory,
      onConnected: () => {
        if (!activeConfig || connectionState.value === 'unavailable' || connectionState.value === 'stopped') {
          return;
        }
        connectionState.value = 'live';
        clearPollTimer();
      },
      onDisconnected: event => {
        if (!activeConfig || connectionState.value === 'unavailable' || connectionState.value === 'stopped') {
          return;
        }
        if (event.code === WS_CLOSE_KICKED_OUT) {
          markUnavailable(SCREEN_ERROR_CODES.SHARE_REVOKED, event.reason || '连接已被管理员强退或大屏已下线');
          return;
        }
        connectionState.value = 'reconnecting';
        syncPollingSchedule();
      },
    },
  );

  ws.subscribe<ScreenMetricsFramePayload>('screen:metrics', payload => {
    if (!payload || !Array.isArray(payload.items)) {
      return;
    }
    applyMetricItems(payload.items);
  });

  ws.subscribe<ScreenPublishedFramePayload>('screen:published', payload => {
    if (payload && activeConfig?.onPublished) {
      void activeConfig.onPublished(payload);
    }
  });

  ws.subscribe<ScreenOfflineFramePayload>('screen:offline', () => {
    markUnavailable(SCREEN_ERROR_CODES.OFFLINE);
  });

  if (typeof document !== 'undefined') {
    useEventListener(document, 'visibilitychange', () => {
      if (!activeConfig) {
        return;
      }
      if (!isPageVisible()) {
        clearPollTimer();
        return;
      }
      if (connectionState.value === 'polling' || connectionState.value === 'reconnecting') {
        void refreshSnapshot();
        syncPollingSchedule();
      }
    });
  }

  /**
   * 启动大屏数据流（先出首帧快照，再按 realtimeEnabled 协商 WS 或降级轮询）。
   */
  async function start(config: ScreenLiveStreamStartConfig): Promise<void> {
    stop();
    sessionGeneration += 1;
    const expectedGen = sessionGeneration;

    activeConfig = config;
    pendingInitialTicket = config.initialWsTicket?.trim() || null;
    unavailableCode.value = null;
    unavailableMessage.value = '';
    snapshotLoaded.value = false;
    connectionState.value = config.realtimeEnabled ? 'connecting' : 'polling';

    const ok = await refreshSnapshot();
    if (expectedGen !== sessionGeneration || !activeConfig) {
      return;
    }
    if (!ok && isUnavailableState()) {
      return;
    }

    if (!config.realtimeEnabled) {
      connectionState.value = 'polling';
      syncPollingSchedule();
      return;
    }

    unsubscribeChannelFn = ws.subscribeChannel(config.groupId);
    void ws.open().catch(() => {
      // 连接握手失败由 onDisconnected / 降级轮询与 urlResolver 统一收敛，阻断未捕获拒绝
    });
  }

  /**
   * 主动停止全部 WS 连接、通道订阅与轮询定时器。
   */
  function stop(): void {
    sessionGeneration += 1;
    clearPollTimer();
    releaseChannelSubscription();
    pendingInitialTicket = null;
    activeConfig = null;
    ws.close(1000, 'client_stop');
    connectionState.value = 'stopped';
  }

  onScopeDispose(() => {
    stop();
  });

  return {
    connectionState: readonly(connectionState),
    unavailableCode: readonly(unavailableCode),
    unavailableMessage: readonly(unavailableMessage),
    metricsByWidgetKey: readonly(metricsByWidgetKey),
    snapshotLoaded: readonly(snapshotLoaded),
    lastUpdatedAt: readonly(lastUpdatedAt),
    wsStatus: ws.status,
    start,
    refreshSnapshot,
    stop,
    markUnavailable,
  };
}
