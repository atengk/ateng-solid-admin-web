import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineComponent } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import { createSolidSlotRegistry } from '@/extensions/registry';
import { SOLID_SLOT_TARGETS, type SolidSlotContext, type SolidSlotTarget } from '@/extensions/types';
import {
  buildDynamicViewLookup,
  normalizeExtensionModuleViewKey,
  resolveDynamicViewComponent,
} from '@/extensions/viewResolver';

/**
 * 扩展架构边界与插槽注册表核心守卫测试：
 * 验证核心源码零静态导入具体扩展模块、零残余标识命名、视图短路径归一化以及 Fail-Closed 注册表契约。
 *
 * @author Ateng
 * @since 2026-12-03
 */

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_WEB_ROOT = path.resolve(CURRENT_DIR, '../..');
const SRC_ROOT = path.join(ADMIN_WEB_ROOT, 'src');

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (/\.(ts|vue|css|html)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function createContext(enabledIds: string[]): SolidSlotContext {
  const normalized = enabledIds.map(item => item.trim().toLowerCase());
  return {
    enabledExtensions: normalized,
    loginExtensionMetadata: {},
    enabledGrantTypes: ['password'],
    tenantEnabled: false,
    roles: [],
    permissions: [],
    hasExtension: id => normalized.includes(id.trim().toLowerCase()),
    hasRole: () => false,
    hasPermission: () => false,
  };
}

describe('extension architecture & slot registry invariants', () => {
  it('enforces zero static imports from src/modules/<ext> and zero customize residual tokens in src/', () => {
    const files = walkSourceFiles(SRC_ROOT);
    expect(files.length).toBeGreaterThan(0);

    const concreteModuleImportPattern =
      /(?:\bfrom\s+|import\s*\(|\bimport\s+)['"`](?:@\/|\.\.\/|\.\/)modules\/(?:ext|biz)-[a-z0-9-]+/;
    const residualSlugPattern = /(?<![-.\w])solid-ext-[a-z0-9-]+(?![-.\w])/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');
      expect(content, `${rel} 不得静态引用具体扩展模块`).not.toMatch(concreteModuleImportPattern);
      expect(content, `${rel} 不得包含触发脱壳残留扫描的 solid-ext-* 标识`).not.toMatch(
        residualSlugPattern,
      );
    }
  });

  it('normalizes extension module view keys without colliding with core views', () => {
    expect(normalizeExtensionModuleViewKey('../modules/ext-file/views/index.vue')).toBe(
      'ext/file/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-notice/views/inbox/index.vue')).toBe(
      'ext/notice/inbox/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-job-local/views/task/index.vue')).toBe(
      'ext/job-local/task/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-auth-mfa/views/index.vue')).toBe(
      'ext/auth-mfa/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-pay/views/index.vue')).toBe(
      'ext/pay/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-document/views/index.vue')).toBe(
      'ext/document/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-i18n/views/index.vue')).toBe(
      'ext/i18n/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-ai/views/chat/index.vue')).toBe(
      'ext/ai/chat/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-ai/views/kb/index.vue')).toBe(
      'ext/ai/kb/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-ai/views/assistant/index.vue')).toBe(
      'ext/ai/assistant/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-ai/views/model/index.vue')).toBe(
      'ext/ai/model/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-ai/views/quota/index.vue')).toBe(
      'ext/ai/quota/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-member/views/users/index.vue')).toBe(
      'ext/member/users/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-member/views/clients/index.vue')).toBe(
      'ext/member/clients/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-member/views/versions/index.vue')).toBe(
      'ext/member/versions/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-desktop/views/releases/index.vue')).toBe(
      'ext/desktop/releases/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-desktop/views/devices/index.vue')).toBe(
      'ext/desktop/devices/index',
    );
    // === EXT:PORTAL_CFG:START ===
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/site/index.vue')).toBe(
      'ext/portal/site/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/blocks/index.vue')).toBe(
      'ext/portal/blocks/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/entries/index.vue')).toBe(
      'ext/portal/entries/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/docs/index.vue')).toBe(
      'ext/portal/docs/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/downloads/index.vue')).toBe(
      'ext/portal/downloads/index',
    );
    expect(normalizeExtensionModuleViewKey('../modules/ext-portal/views/leads/index.vue')).toBe(
      'ext/portal/leads/index',
    );
    // === EXT:PORTAL_CFG:END ===
    // === EXT:JOB_CFG:START ===
    expect(normalizeExtensionModuleViewKey('../modules/ext-job/views/index.vue')).toBe(
      'ext/job/index',
    );
    // === EXT:JOB_CFG:END ===
    expect(normalizeExtensionModuleViewKey('../modules/ext-file/components/Preview.vue')).toBeUndefined();
    expect(
      normalizeExtensionModuleViewKey('../modules/ext-file/components/ExtFileShareTab.vue'),
    ).toBeUndefined();

    const coreLoader = async () => ({
      default: defineComponent({ name: 'CoreSystemUser', template: '<div>core</div>' }),
    });
    const hijackLoader = async () => ({
      default: defineComponent({ name: 'ExtHijack', template: '<div>hijack</div>' }),
    });
    const extLoader = async () => ({
      default: defineComponent({ name: 'ExtNoticePage', template: '<div>notice</div>' }),
    });

    const lookup = buildDynamicViewLookup(
      { '../views/system/user/index.vue': coreLoader },
      {
        '../modules/ext-notice/views/index.vue': extLoader,
        '../modules/ext-system/views/user/index.vue': hijackLoader,
      },
    );

    expect(resolveDynamicViewComponent('ext/notice/index', lookup)).toBe(extLoader);
    expect(resolveDynamicViewComponent('EXT/Notice', lookup)).toBe(extLoader);
    expect(resolveDynamicViewComponent('system/user/index', lookup)).toBe(coreLoader);
  });

  it('filters invalid targets/ids, enforces fail-closed backend gating, catches isAvailable errors, and preserves order without calling loaders', () => {
    const registry = createSolidSlotRegistry();
    const loaderA = vi.fn(async () => ({ default: defineComponent({ template: '<span />' }) }));
    const loaderB = vi.fn(async () => ({ default: defineComponent({ template: '<span />' }) }));
    const loaderC = vi.fn(async () => ({ default: defineComponent({ template: '<span />' }) }));

    expect(registry.registerModule({ id: 'Invalid_Id!' })).toBe(false);
    expect(
      registry.registerModule({
        id: 'alpha',
        slots: [
          { target: 'header-right', key: 'second', order: 20, loader: loaderA },
          {
            target: 'unknown-target' as SolidSlotTarget,
            key: 'ignored',
            order: 1,
            loader: loaderB,
          },
          {
            target: 'header-right',
            key: 'broken',
            order: 5,
            loader: loaderB,
            isAvailable: () => {
              throw new Error('boom');
            },
          },
        ],
      }),
    ).toBe(true);

    expect(
      registry.registerModule({
        id: 'beta',
        slots: [{ target: 'header-right', key: 'first', order: 10, loader: loaderC }],
      }),
    ).toBe(true);

    // 后端均未启用时 Fail-Closed 返回 []
    expect(registry.resolveSlots('header-right', createContext([]))).toEqual([]);

    // 仅启用 alpha 与 beta 后按 order 升序返回有效插槽，异常 predicate 记 warn 降级过滤且绝不提前触发 loader
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const resolved = registry.resolveSlots('header-right', createContext(['alpha', 'beta']));
    expect(resolved.map(item => `${item.moduleId}:${item.key}:${item.order}`)).toEqual([
      'beta:first:10',
      'alpha:second:20',
    ]);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(loaderA).not.toHaveBeenCalled();
    expect(loaderB).not.toHaveBeenCalled();
    expect(loaderC).not.toHaveBeenCalled();
  });

  it('registers login-tab as valid slot target and gates slots by enabledGrantTypes without eager loading', () => {
    const registry = createSolidSlotRegistry();
    const smsLoader = vi.fn(async () => ({ default: defineComponent({ template: '<span />' }) }));
    const emailLoader = vi.fn(async () => ({ default: defineComponent({ template: '<span />' }) }));

    expect(
      registry.registerModule({
        id: 'auth-otp',
        slots: [
          {
            target: 'login-tab',
            key: 'email',
            label: '邮箱登录',
            order: 20,
            isAvailable: ctx => ctx.enabledGrantTypes.includes('email'),
            loader: emailLoader,
          },
          {
            target: 'login-tab',
            key: 'sms',
            label: '短信登录',
            order: 10,
            isAvailable: ctx => ctx.enabledGrantTypes.includes('sms'),
            loader: smsLoader,
          },
        ],
      }),
    ).toBe(true);

    const smsOnlyCtx: SolidSlotContext = {
      ...createContext(['auth-otp']),
      enabledGrantTypes: ['password', 'sms'],
    };
    const smsResolved = registry.resolveSlots('login-tab', smsOnlyCtx);
    expect(smsResolved.map(item => `${item.key}:${item.label}:${item.order}`)).toEqual([
      'sms:短信登录:10',
    ]);

    const bothCtx: SolidSlotContext = {
      ...createContext(['auth-otp']),
      enabledGrantTypes: ['password', 'email', 'sms'],
    };
    expect(registry.resolveSlots('login-tab', bothCtx).map(item => item.key)).toEqual([
      'sms',
      'email',
    ]);
    expect(smsLoader).not.toHaveBeenCalled();
    expect(emailLoader).not.toHaveBeenCalled();
  });

  it('enforces zero vue-i18n dependency in package.json and src/', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ADMIN_WEB_ROOT, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.['vue-i18n']).toBeUndefined();
    expect(pkg.devDependencies?.['vue-i18n']).toBeUndefined();

    const files = walkSourceFiles(SRC_ROOT);
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');
      expect(content, `${rel} 严禁引入 vue-i18n`).not.toMatch(/['"`]vue-i18n['"`]/);
    }
  });

  it('registers login-header-right, login-challenge and oper-log-detail slot targets with fail-closed lazy loading and restricts barcode-vue to /qrcode subpath inside ext-auth-mfa and ext-pay', () => {
    expect(SOLID_SLOT_TARGETS).toEqual([
      'login-header-right',
      'login-tab',
      'login-extra',
      'login-challenge',
      'header-right',
      'profile-tab',
      'oper-log-detail',
    ]);

    const registry = createSolidSlotRegistry();
    const challengeLoader = vi.fn(async () => ({ default: defineComponent({ template: '<div />' }) }));
    const auditDiffLoader = vi.fn(async () => ({ default: defineComponent({ template: '<div />' }) }));
    expect(
      registry.registerModule({
        id: 'auth-mfa',
        slots: [
          {
            target: 'login-challenge',
            key: 'mfa',
            label: '多因素认证',
            order: 10,
            isAvailable: ctx => ctx.hasExtension('auth-mfa'),
            loader: challengeLoader,
          },
        ],
      }),
    ).toBe(true);
    expect(
      registry.registerModule({
        id: 'audit-diff',
        slots: [
          {
            target: 'oper-log-detail',
            key: 'oper-log-audit-diff',
            label: '数据变更明细',
            order: 10,
            isAvailable: ctx => ctx.hasExtension('audit-diff') && ctx.hasPermission('ext:audit-diff:list'),
            loader: auditDiffLoader,
          },
        ],
      }),
    ).toBe(true);

    expect(registry.resolveSlots('login-challenge', createContext([]))).toEqual([]);
    const resolved = registry.resolveSlots('login-challenge', createContext(['auth-mfa']));
    expect(resolved.map(item => `${item.moduleId}:${item.key}:${item.order}`)).toEqual([
      'auth-mfa:mfa:10',
    ]);
    expect(challengeLoader).not.toHaveBeenCalled();

    // oper-log-detail 须同时启用 audit-diff 且具备 ext:audit-diff:list 权限才可解析，始终禁止预加载 loader
    expect(registry.resolveSlots('oper-log-detail', createContext([]))).toEqual([]);
    expect(registry.resolveSlots('oper-log-detail', createContext(['audit-diff']))).toEqual([]);
    const permittedCtx: SolidSlotContext = {
      ...createContext(['audit-diff']),
      permissions: ['ext:audit-diff:list'],
      hasPermission: code =>
        Array.isArray(code)
          ? code.includes('ext:audit-diff:list')
          : code === 'ext:audit-diff:list',
    };
    expect(
      registry
        .resolveSlots('oper-log-detail', permittedCtx)
        .map(item => `${item.moduleId}:${item.key}:${item.order}`),
    ).toEqual(['audit-diff:oper-log-audit-diff:10']);
    expect(auditDiffLoader).not.toHaveBeenCalled();

    const files = walkSourceFiles(SRC_ROOT);
    const barcodeRootImportPattern = /@atengk\/barcode-vue(['"`])/;
    const barcodeSubpathPattern = /@atengk\/barcode-vue\//;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');
      expect(content, `${rel} 严禁从 @atengk/barcode-vue 根入口全量导入`).not.toMatch(
        barcodeRootImportPattern,
      );
      if (
        !rel.startsWith('src/modules/ext-auth-mfa/') &&
        !rel.startsWith('src/modules/ext-pay/')
      ) {
        expect(content, `${rel} 不得在核心或无关扩展中耦合 @atengk/barcode-vue`).not.toMatch(
          barcodeSubpathPattern,
        );
      }
    }
  });

  it('isolates flow-vue and form-designer-vue inside ext-workflow and restricts runtime views to ./viewer and ./renderer subpaths', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const workflowPkgPattern = /@atengk\/(?:flow-vue|form-designer-vue)(?:\/|['"`])/;
    const flowRootImportPattern = /@atengk\/flow-vue(['"`])/;
    const formRootImportPattern = /@atengk\/form-designer-vue(['"`])/;

    const runtimeOnlyPrefixes = [
      'src/modules/ext-workflow/views/start/',
      'src/modules/ext-workflow/views/workbench/',
      'src/modules/ext-workflow/views/definition/',
      'src/modules/ext-workflow/views/instance/',
      'src/modules/ext-workflow/form/',
      'src/modules/ext-workflow/workflowHelper.ts',
    ];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');

      if (!rel.startsWith('src/modules/ext-workflow/')) {
        expect(
          content,
          `${rel} 不得在核心或无关扩展中耦合 @atengk/flow-vue 或 @atengk/form-designer-vue`,
        ).not.toMatch(workflowPkgPattern);
        continue;
      }

      const isRuntimeOnly =
        runtimeOnlyPrefixes.some(prefix => rel.startsWith(prefix)) ||
        (rel.startsWith('src/modules/ext-workflow/components/') &&
          !rel.startsWith('src/modules/ext-workflow/components/designer/'));

      if (isRuntimeOnly) {
        expect(content, `${rel} 严禁从 @atengk/flow-vue 根入口全量导入`).not.toMatch(
          flowRootImportPattern,
        );
        expect(content, `${rel} 严禁从 @atengk/form-designer-vue 根入口全量导入`).not.toMatch(
          formRootImportPattern,
        );
      }
    }
  });

  it('isolates file-viewer-vue and print-vue inside ext-document and forbids ./pdf and ./lodop subpaths across src/', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const docPkgPattern = /@atengk\/(?:file-viewer-vue|print-vue)(?:\/|['"`])/;
    const forbiddenPrintSubpathPattern = /@atengk\/print-vue\/(?:pdf|lodop)/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');

      expect(content, `${rel} 严禁引入重型 @atengk/print-vue/pdf 或 ./lodop 子包`).not.toMatch(
        forbiddenPrintSubpathPattern,
      );

      if (!rel.startsWith('src/modules/ext-document/')) {
        expect(
          content,
          `${rel} 不得在核心或无关扩展中耦合 @atengk/file-viewer-vue 或 @atengk/print-vue`,
        ).not.toMatch(docPkgPattern);
      }
    }
  });

  it('isolates ai-chat-vue inside ext-ai and forbids optional mermaid dependency across package.json and src/', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ADMIN_WEB_ROOT, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.mermaid).toBeUndefined();
    expect(pkg.devDependencies?.mermaid).toBeUndefined();

    const files = walkSourceFiles(SRC_ROOT);
    const aiChatPkgPattern = /@atengk\/ai-chat-vue(?:\/|['"`])/;
    const mermaidPattern = /['"`]mermaid['"`]/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');

      expect(content, `${rel} 首期严禁引入 mermaid 依赖`).not.toMatch(mermaidPattern);
      if (!rel.startsWith('src/modules/ext-ai/')) {
        expect(
          content,
          `${rel} 不得在核心或无关扩展中耦合 @atengk/ai-chat-vue`,
        ).not.toMatch(aiChatPkgPattern);
      }
    }
  });

  // === EXT:PORTAL_CFG:START ===
  it('isolates @atengk/editor-vue strictly inside ext-portal without leaking into core or other extensions', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const editorPkgPattern = /@atengk\/editor-vue(?:\/|['"`])/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');
      if (!rel.startsWith('src/modules/ext-portal/')) {
        expect(
          content,
          `${rel} 不得在核心或无关扩展中耦合 @atengk/editor-vue`,
        ).not.toMatch(editorPkgPattern);
      }
    }
  });
  // === EXT:PORTAL_CFG:END ===

  // === EXT:JOB_CFG:START ===
  it('isolates @atengk/job-embed strictly inside ext-job without leaking into core or other extensions', () => {
    const files = walkSourceFiles(SRC_ROOT);
    const jobEmbedPkgPattern = /@atengk\/job-embed(?:\/|['"`])/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(ADMIN_WEB_ROOT, filePath).replace(/\\/g, '/');
      if (!rel.startsWith('src/modules/ext-job/')) {
        expect(
          content,
          `${rel} 不得在核心或无关扩展中耦合 @atengk/job-embed`,
        ).not.toMatch(jobEmbedPkgPattern);
      }
    }
  });
  // === EXT:JOB_CFG:END ===
});
