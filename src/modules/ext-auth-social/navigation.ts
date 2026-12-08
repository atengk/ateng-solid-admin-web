/**
 * 第三方社交授权外部页面跳转辅助工具（集中收口协议白名单与浏览器导航边界，便于离线测试打桩）。
 *
 * @author Ateng
 * @since 2026-12-08
 */

/**
 * 校检并跳转至第三方授权页 URL（仅放行 `http://` 与 `https://` 协议）。
 *
 * @param url 后端 `/admin/ext/auth-social/authorize` 返回的授权地址
 */
export function redirectBrowserToAuthorizeUrl(url: string): void {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error('第三方授权跳转地址为空');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('第三方授权跳转地址格式不合法');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持跳转 http(s) 第三方授权地址');
  }
  if (typeof window !== 'undefined' && typeof window.location?.assign === 'function') {
    window.location.assign(parsed.toString());
  }
}
