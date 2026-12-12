import { createHttpClient } from '@atengk/core';
import { DEFAULT_API_TIMEOUT_MS, resolveApiTimeoutMs } from '@/utils/http';
import type {
  PublicScreenMetaVO,
  PublicScreenUnlockRequest,
  PublicScreenUnlockVO,
  ScreenSnapshotVO,
  ScreenThemeCode,
  ScreenWsTicketVO,
} from './types';

/**
 * 公开免登录受控投屏 HTTP 客户端（/public/ext/screen/**）。
 * 物理隔离于 adminHttpClient：不绑定 authManager 与 tenantManager，避免 401 口令错误或过期误触管理端全局跳登录。
 *
 * @author Ateng
 * @since 2026-12-12
 */

const PUBLIC_SCREEN_BASE = '/public/ext/screen';

/** 公开投屏只读访问凭证请求头名称。 */
export const SHARE_ACCESS_HEADER = 'X-Screen-Share-Token';

/**
 * 公开免登录投屏专用无认证 HTTP 客户端单例。
 */
export const publicScreenHttpClient = createHttpClient({
  baseURL: import.meta.env.VITE_API_BASE_URL || '',
  timeout: resolveApiTimeoutMs(import.meta.env.VITE_API_TIMEOUT) || DEFAULT_API_TIMEOUT_MS,
  unwrap: true,
});

function normalizeTheme(value: unknown): ScreenThemeCode {
  if (value === 'ateng-dark' || value === 'ateng-light') {
    return value;
  }
  return 'ateng-screen-dark';
}

/**
 * 获取受控分享前置展示元信息（未解锁绝不返还画布与指标）。
 *
 * @param shareToken 分享路径令牌
 */
export async function getPublicScreenMeta(shareToken: string): Promise<PublicScreenMetaVO> {
  const meta = await publicScreenHttpClient.get<PublicScreenMetaVO>(
    `${PUBLIC_SCREEN_BASE}/shares/${encodeURIComponent(shareToken.trim())}/meta`,
  );
  return {
    ...meta,
    passcodeRequired: Boolean(meta.passcodeRequired),
    canvasWidth: Number(meta.canvasWidth) || 1920,
    canvasHeight: Number(meta.canvasHeight) || 1080,
    themeCode: normalizeTheme(meta.themeCode),
  };
}

/**
 * 执行公开投屏两步解锁的第二步（口令防爆破核验 -> 颁发只读访问凭证与首连 WS 票据）。
 *
 * @param shareToken 分享路径令牌
 * @param payload    可选查看口令请求体
 */
export async function unlockPublicScreen(
  shareToken: string,
  payload?: PublicScreenUnlockRequest,
): Promise<PublicScreenUnlockVO> {
  const unlocked = await publicScreenHttpClient.post<
    PublicScreenUnlockVO,
    PublicScreenUnlockRequest
  >(
    `${PUBLIC_SCREEN_BASE}/shares/${encodeURIComponent(shareToken.trim())}/unlock`,
    payload ?? {},
  );
  return {
    ...unlocked,
    screenId: String(unlocked.screenId ?? ''),
    publishedVersion: Number(unlocked.publishedVersion) || 1,
    accessExpiresInSeconds: Number(unlocked.accessExpiresInSeconds) || 0,
    realtimeEnabled: Boolean(unlocked.realtimeEnabled),
  };
}

/**
 * 凭有效 X-Screen-Share-Token 拉取已发布大屏全卡指标快照。
 *
 * @param shareToken       分享路径令牌
 * @param shareAccessToken 解锁颁发的只读访问凭证
 */
export async function getPublicScreenSnapshot(
  shareToken: string,
  shareAccessToken: string,
): Promise<ScreenSnapshotVO> {
  const snapshot = await publicScreenHttpClient.post<ScreenSnapshotVO>(
    `${PUBLIC_SCREEN_BASE}/shares/${encodeURIComponent(shareToken.trim())}/metrics/snapshot`,
    undefined,
    {
      headers: {
        [SHARE_ACCESS_HEADER]: shareAccessToken,
      },
    },
  );
  return {
    ...snapshot,
    screenId: String(snapshot.screenId ?? ''),
    mode: 'published',
    version: Number(snapshot.version) || 1,
    items: Array.isArray(snapshot.items) ? snapshot.items : [],
  };
}

/**
 * 凭有效 X-Screen-Share-Token 换取新的 15 秒一次性 WS 短票据（供断线重连换票）。
 *
 * @param shareToken       分享路径令牌
 * @param shareAccessToken 解锁颁发的只读访问凭证
 */
export async function issuePublicScreenWsTicket(
  shareToken: string,
  shareAccessToken: string,
): Promise<ScreenWsTicketVO> {
  return publicScreenHttpClient.post<ScreenWsTicketVO>(
    `${PUBLIC_SCREEN_BASE}/shares/${encodeURIComponent(shareToken.trim())}/ws-ticket`,
    undefined,
    {
      headers: {
        [SHARE_ACCESS_HEADER]: shareAccessToken,
      },
    },
  );
}
