/**
 * 同源内嵌 Swagger UI 的实时会话请求拦截与原生授权退让辅助。
 *
 * @author Ateng
 * @since 2026-12-06
 */

/**
 * 同源内嵌 Swagger UI 默认入口路径。
 */
export const OPENAPI_SWAGGER_UI_PATH = '/swagger-ui/index.html';

/**
 * 安装同源 `fetch` 拦截器所需的实时状态读取契约。
 */
export interface SameOriginAuthBridgeOptions {
  /**
   * 是否处于“跟随当前登录态”开启态（返回 false 时完全退让给原生手工授权）
   */
  shouldFollowSession: () => boolean;
  /**
   * 实时读取当前管理端令牌（satoken-admin）
   */
  getToken: () => string | null | undefined;
  /**
   * 实时读取当前工作租户标识（X-Tenant-Id）
   */
  getTenantId: () => string | null | undefined;
  /**
   * 可选同源基准 origin（默认读取 targetWindow.location.origin）
   */
  baseOrigin?: string;
}

const RAW_FETCH_SYMBOL = Symbol('SOLID_OPENAPI_RAW_FETCH');
const CLEANUP_SYMBOL = Symbol('SOLID_OPENAPI_CLEANUP');

type BridgeTargetWindow = Window & {
  Headers?: typeof Headers;
  Request?: typeof Request;
  [RAW_FETCH_SYMBOL]?: typeof fetch;
  [CLEANUP_SYMBOL]?: () => void;
};

/**
 * 解析并校验请求目标是否为同源 `/admin` 或 `/admin/**` 业务接口地址。
 * 非同源或文档静态资源/Schema 请求一律返回 null，确保绝不向外部或静态资源注入管理端凭据。
 *
 * @param input fetch 首参（URL 字符串、URL 对象或 Request）
 * @param baseOrigin 宿主同源 origin
 * @returns 命中同源 `/admin/**` 时返回解析后的 URL，否则返回 null
 */
export function resolveSameOriginAdminUrl(
  input: RequestInfo | URL,
  baseOrigin: string,
): URL | null {
  if (!baseOrigin) {
    return null;
  }
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input && typeof input === 'object' && 'url' in input
          ? String(input.url)
          : '';
  if (!rawUrl) {
    return null;
  }
  try {
    const resolved = new URL(rawUrl, baseOrigin);
    if (resolved.origin !== baseOrigin) {
      return null;
    }
    if (resolved.pathname === '/admin' || resolved.pathname.startsWith('/admin/')) {
      return resolved;
    }
    return null;
  } catch {
    return null;
  }
}

function mergeRequestHeaders(
  targetWindow: BridgeTargetWindow,
  input: RequestInfo | URL,
  init?: RequestInit,
): Headers {
  const HeadersCtor = targetWindow.Headers || Headers;
  const baseHeaders =
    input && typeof input === 'object' && 'headers' in input && input.headers
      ? new HeadersCtor(input.headers)
      : new HeadersCtor();
  if (init?.headers) {
    const overrideHeaders = new HeadersCtor(init.headers);
    overrideHeaders.forEach((value: string, key: string) => {
      baseHeaders.set(key, value);
    });
  }
  return baseHeaders;
}

function forwardAdminFetch(
  originalFetch: typeof fetch,
  bridgeWindow: BridgeTargetWindow,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  headers?: Headers,
): Promise<Response> {
  const isRequestObject =
    typeof input === 'object' && input !== null && !(input instanceof URL) && 'url' in input;
  const nextInit: RequestInit = headers
    ? { ...init, headers, credentials: 'omit' }
    : { ...init, credentials: 'omit' };
  if (isRequestObject) {
    const RequestCtor = bridgeWindow.Request || Request;
    return originalFetch(new RequestCtor(input as Request, nextInit));
  }
  return originalFetch(input, nextInit);
}

/**
 * 在同源 `iframe.contentWindow` 包装 `fetch`：
 * 开启“跟随当前登录态”时对同源 `/admin/**` 请求动态注入最新 `satoken-admin` 与 `X-Tenant-Id`；
 * 关闭时彻底退让，不触碰、不覆写 Swagger UI 原生 Authorize 手填请求头。
 *
 * @param targetWindow 同源 iframe 的 contentWindow
 * @param options 动态读取登录态与租户态的回调配置
 * @returns 卸载还原原始 fetch 的清理函数
 */
export function installSameOriginFetchInterceptor(
  targetWindow: Window,
  options: SameOriginAuthBridgeOptions,
): () => void {
  const bridgeWindow = targetWindow as BridgeTargetWindow;
  if (typeof bridgeWindow.fetch !== 'function') {
    return () => {};
  }

  bridgeWindow[CLEANUP_SYMBOL]?.();

  const originalFetch = bridgeWindow[RAW_FETCH_SYMBOL] ?? bridgeWindow.fetch.bind(bridgeWindow);
  bridgeWindow[RAW_FETCH_SYMBOL] = originalFetch;

  const baseOrigin = options.baseOrigin || bridgeWindow.location?.origin || '';

  const wrappedFetch: typeof fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const adminUrl = resolveSameOriginAdminUrl(input, baseOrigin);
    if (!adminUrl) {
      return originalFetch(input, init);
    }

    // 剥离隐式同源 Cookie，确保完全以 Header 鉴权为准；关闭开关时彻底退让给原生 Authorize
    if (!options.shouldFollowSession()) {
      return forwardAdminFetch(originalFetch, bridgeWindow, input, init);
    }

    const headers = mergeRequestHeaders(bridgeWindow, input, init);
    const token = options.getToken()?.trim() ?? '';
    const tenantId = options.getTenantId()?.trim() || '0';
    if (token) {
      headers.set('satoken-admin', token);
    }
    headers.set('X-Tenant-Id', tenantId);
    return forwardAdminFetch(originalFetch, bridgeWindow, input, init, headers);
  };

  bridgeWindow.fetch = wrappedFetch;

  const cleanup = () => {
    if (bridgeWindow.fetch === wrappedFetch) {
      bridgeWindow.fetch = originalFetch;
    }
    delete bridgeWindow[CLEANUP_SYMBOL];
  };
  bridgeWindow[CLEANUP_SYMBOL] = cleanup;
  return cleanup;
}
