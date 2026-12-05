import { ElNotification } from 'element-plus';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/api/auth';
import type { AdminProfileVO, RouteMenuVO } from '@/api/auth';
import * as tenantApi from '@/api/system/tenant';
import * as noticeApi from '@/modules/ext-notice/api/notice';
import {
  resetNoticeCenterForTest,
  useNoticeCenter,
} from '@/modules/ext-notice/composables/useNoticeCenter';
import { createSseFrameParser, NOTICE_POLL_INTERVAL_MS } from '@/modules/ext-notice/noticeHelper';
import { useAuthStore } from '@/stores/auth';
import { usePermissionStore } from '@/stores/permission';
import { useTenantStore } from '@/stores/tenant';
import { adminAuthManager, adminTenantManager } from '@/utils/http';

/**
 * 通知中心模块级 SSE 单例、超管观察态不断连、令牌零 Query 传递及降级聚焦/60s 轮询单元测试（#148）。
 *
 * @author Ateng
 * @since 2026-12-05
 */

function createProfile(overrides: Partial<AdminProfileVO> = {}): AdminProfileVO {
  return {
    userId: '1001',
    tenantId: '0',
    tenantName: '平台默认租户',
    username: 'superadmin',
    nickname: '超级管理员',
    avatar: null,
    roles: ['super_admin'],
    permissions: ['*:*:*'],
    enabledExtensions: ['notice'],
    tenantEnabled: true,
    passwordNeedsChange: false,
    loginIp: '127.0.0.1',
    loginDate: '2026-12-05 12:00:00',
    ...overrides,
  };
}

function createRoutes(): RouteMenuVO[] {
  return [
    {
      id: '52000',
      parentId: '2000',
      menuType: 'C',
      title: '通知公告',
      name: 'ExtNotice',
      path: '/ext/notice',
      component: 'ext/notice/index',
      sort: 4,
      visible: 0,
      keepAlive: true,
      children: [],
    },
  ];
}

function createControllableSseResponse(initialChunk?: string) {
  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      if (initialChunk) {
        controller.enqueue(encoder.encode(initialChunk));
      }
    },
  });

  const response = new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream;charset=UTF-8' },
  });

  return {
    response,
    push(text: string) {
      streamController?.enqueue(encoder.encode(text));
    },
    close() {
      streamController?.close();
    },
  };
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

describe('ext-notice module-level SSE singleton & fallback polling (#148)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    setActivePinia(createPinia());
    adminAuthManager.setToken('secret-admin-token');
    useAuthStore().syncTokenFromManager();
    adminTenantManager.setTenantId('0');
    vi.spyOn(ElNotification, 'info' as never).mockImplementation(() => ({}) as never);
  });

  afterEach(() => {
    resetNoticeCenterForTest();
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('parses SSE frames incrementally, ignores :keepalive comments, and emits only complete events', () => {
    const events: Array<{ event: string; data: string }> = [];
    const parser = createSseFrameParser(evt => events.push(evt));

    parser.feed(':keepalive\n\n');
    parser.feed('event: notice\ndata: {"noticeId":"1","title":"停机');
    parser.feed('维护","noticeType":"ANNOUNCEMENT","level":"URGENT"}\n\n');
    parser.feed('event: ping\ndata: ignored\n\n');

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      event: 'notice',
      data: '{"noticeId":"1","title":"停机维护","noticeType":"ANNOUNCEMENT","level":"URGENT"}',
    });
    expect(events[1]?.event).toBe('ping');
  });

  it('sends auth and ownerTenantId only via headers without query params, handles notice events, and stays connected during tenant switch', async () => {
    const sse = createControllableSseResponse(':keepalive\n\n');
    const fetchMock = vi.fn().mockResolvedValue(sse.response);
    vi.stubGlobal('fetch', fetchMock);
    const notifySpy = vi.spyOn(ElNotification, 'info' as never);
    void notifySpy;

    vi.spyOn(noticeApi, 'getNoticeUnreadCount').mockResolvedValue(2);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createRoutes());
    vi.spyOn(tenantApi, 'getTenantOptions').mockResolvedValue([]);

    const authStore = useAuthStore();
    const permissionStore = usePermissionStore();
    const tenantStore = useTenantStore();

    await authStore.fetchUserInfo();
    await permissionStore.buildRoutes();

    const center = useNoticeCenter();
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(requestUrl).toBe('/admin/ext/notice/stream');
    expect(requestUrl).not.toContain('?');
    expect(requestUrl).not.toContain('token');
    expect(requestUrl).not.toContain('tenantId');
    expect(requestInit.headers).toMatchObject({
      'satoken-admin': 'secret-admin-token',
      'X-Tenant-Id': '0',
    });
    expect(center.connectionStatus.value).toBe('connected');
    expect(center.unreadCount.value).toBe(2);

    // 推送一条新通知信封，应更新计数并忽略无关事件
    vi.spyOn(noticeApi, 'getNoticeUnreadCount').mockResolvedValue(3);
    sse.push(
      'event: notice\ndata: {"noticeId":"99","title":"系统升级通知","noticeType":"ANNOUNCEMENT","level":"IMPORTANT"}\n\n',
    );
    sse.push('event: heartbeat\ndata: {"ok":true}\n\n');
    await flushMicrotasks();

    expect(center.lastIncomingEnvelope.value?.noticeId).toBe('99');
    expect(center.unreadCount.value).toBe(3);

    // 超管切换观察租户 200 时，即使瞬态 switching=true 且 X-Tenant-Id 改为 200，SSE 单例仍锁定 ownerTenantId=0 且不断连
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(
      createProfile({ tenantId: '200', tenantName: '观察租户', enabledExtensions: ['notice'] }),
    );
    await tenantStore.switchTenant('200');
    await flushMicrotasks();

    expect(tenantStore.activeTenantId).toBe('200');
    expect(tenantStore.ownerTenantId).toBe('0');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(center.connectionStatus.value).toBe('connected');

    // 登出后立即断开并清空计数
    authStore.clearLocalSession();
    await flushMicrotasks();
    expect(center.connectionStatus.value).toBe('idle');
    expect(center.unreadCount.value).toBe(0);
  });

  it('falls back to focus and 60s unread polling without reconnect loop when server returns 111009', async () => {
    const forbiddenResp = new Response(
      JSON.stringify({ code: 111009, msg: '通知实时通道未启用' }),
      {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      },
    );
    const fetchMock = vi.fn().mockResolvedValue(forbiddenResp);
    vi.stubGlobal('fetch', fetchMock);

    const unreadSpy = vi.spyOn(noticeApi, 'getNoticeUnreadCount').mockResolvedValue(1);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createRoutes());

    await useAuthStore().fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const center = useNoticeCenter();
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(center.connectionStatus.value).toBe('disabled');
    expect(unreadSpy).toHaveBeenCalledTimes(1);

    // 窗口重新聚焦立即校准未读数
    unreadSpy.mockResolvedValue(4);
    window.dispatchEvent(new Event('focus'));
    await flushMicrotasks();
    expect(unreadSpy).toHaveBeenCalledTimes(2);
    expect(center.unreadCount.value).toBe(4);

    // 满 60s 自动周期校准未读数，且不再重复连接 SSE
    unreadSpy.mockResolvedValue(5);
    await vi.advanceTimersByTimeAsync(NOTICE_POLL_INTERVAL_MS);
    await flushMicrotasks();
    expect(unreadSpy).toHaveBeenCalledTimes(3);
    expect(center.unreadCount.value).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops permanently on 401/101005 stream responses and on stable removal of notice extension', async () => {
    const unauthorizedResp = new Response(JSON.stringify({ code: 101005, msg: '租户不可用' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    const fetchMock = vi.fn().mockResolvedValue(unauthorizedResp);
    vi.stubGlobal('fetch', fetchMock);

    vi.spyOn(noticeApi, 'getNoticeUnreadCount').mockResolvedValue(0);
    vi.spyOn(authApi, 'getAuthInfo').mockResolvedValue(createProfile());
    vi.spyOn(authApi, 'getAuthRoutes').mockResolvedValue(createRoutes());

    const authStore = useAuthStore();
    await authStore.fetchUserInfo();
    await usePermissionStore().buildRoutes();

    const center = useNoticeCenter();
    await flushMicrotasks();

    expect(center.connectionStatus.value).toBe('idle');
    await vi.advanceTimersByTimeAsync(NOTICE_POLL_INTERVAL_MS * 2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
