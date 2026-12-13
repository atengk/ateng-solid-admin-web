import { findNestedTemplatePaths, validateTemplateVariables } from '@atengk/core';
import { ElMessage } from 'element-plus';
import type {
  CardButtonOrientation,
  CardButtonType,
  CardHeaderColor,
  EmailAuthMode,
  MessageBinaryFlag,
  MessageCardConfig,
  MessageChannelSecretStatusVO,
  MessageChannelType,
  MessageContentType,
  MessageLogStatus,
  MessageSendStatus,
} from './api/message';

/**
 * 多通道消息中心权限码、通道×体裁合法约束矩阵、变量校验汇总与脱敏状态格式化纯函数。
 *
 * @author Ateng
 * @since 2026-12-13
 */

/**
 * 消息中心菜单按钮权限码（对齐服务端 sys_menu 57001 ~ 57005）。
 */
export const MESSAGE_PERMS = {
  LIST: 'ext:message:list',
  CHANNEL: 'ext:message:channel',
  TEMPLATE: 'ext:message:template',
  SEND: 'ext:message:send',
  LOG: 'ext:message:log',
} as const;

export const MESSAGE_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const MESSAGE_VARIABLE_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const MAX_SEND_RECEIVERS = 100;
export const MAX_RESEND_ATTEMPTS = 3;

export interface SelectOption<T> {
  label: string;
  value: T;
  hint?: string;
}

export interface TagVisualMeta {
  label: string;
  tagType: 'success' | 'warning' | 'danger' | 'info' | 'primary';
  effect: 'light' | 'plain' | 'dark';
}

export const CHANNEL_TYPE_OPTIONS: readonly SelectOption<MessageChannelType>[] = [
  { label: '企业微信机器人', value: 'WECOM' },
  { label: '钉钉机器人', value: 'DINGTALK' },
  { label: '飞书机器人', value: 'FEISHU' },
  { label: '云短信', value: 'SMS' },
  { label: '电子邮件', value: 'EMAIL' },
];

export const CONTENT_TYPE_OPTIONS: readonly SelectOption<MessageContentType>[] = [
  { label: '纯文本', value: 'TEXT' },
  { label: 'Markdown', value: 'MARKDOWN' },
  { label: '交互卡片', value: 'CARD' },
  { label: 'HTML 富文本', value: 'HTML' },
];

export const CHANNEL_CONTENT_TYPE_MAP: Readonly<
  Record<MessageChannelType, readonly MessageContentType[]>
> = {
  WECOM: ['TEXT', 'MARKDOWN', 'CARD'],
  DINGTALK: ['TEXT', 'MARKDOWN', 'CARD'],
  FEISHU: ['TEXT', 'MARKDOWN', 'CARD'],
  SMS: ['TEXT'],
  EMAIL: ['TEXT', 'HTML'],
};

/**
 * 允许配置的非 Mock 云短信厂商列表（严格对齐后端 MessageChannelCodec.ALLOWED_SMS_SUPPLIERS）。
 */
export const SMS_SUPPLIER_OPTIONS: readonly SelectOption<string>[] = [
  { label: '阿里云短信 (ALIYUN)', value: 'ALIYUN' },
  { label: '腾讯云短信 (TENCENT)', value: 'TENCENT' },
  { label: '华为云短信 (HUAWEI)', value: 'HUAWEI' },
  { label: '云片网 (YUNPIAN)', value: 'YUNPIAN' },
  { label: '天翼云 (CTYUN)', value: 'CTYUN' },
  { label: '百度云 (BAIDU)', value: 'BAIDU' },
  { label: '京东云 (JDCLOUD)', value: 'JDCLOUD' },
  { label: '七牛云 (QINIU)', value: 'QINIU' },
  { label: '网易云信 (NETEASE)', value: 'NETEASE' },
  { label: '容联云通讯 (CLOOPEN)', value: 'CLOOPEN' },
  { label: '创蓝 253 (CHUANGLAN)', value: 'CHUANGLAN' },
  { label: '中国移动 MAS (MAS)', value: 'MAS' },
  { label: '合一短信 (UNISMS)', value: 'UNISMS' },
  { label: '助通科技 (ZHUTONG)', value: 'ZHUTONG' },
  { label: '自定义驱动 (CUSTOM)', value: 'CUSTOM' },
];

export const EMAIL_AUTH_MODE_OPTIONS: readonly SelectOption<EmailAuthMode>[] = [
  { label: '自动协商 (AUTO)', value: 'AUTO' },
  { label: '账号口令/授权码 (PASSWORD)', value: 'PASSWORD' },
  { label: 'OAuth2 令牌 (XOAUTH2)', value: 'XOAUTH2' },
  { label: '无认证内网中继 (NONE)', value: 'NONE' },
];

export const CARD_HEADER_COLOR_OPTIONS: readonly SelectOption<CardHeaderColor>[] = [
  { label: '钴蓝 (BLUE)', value: 'BLUE' },
  { label: '翠绿 (GREEN)', value: 'GREEN' },
  { label: '警示红 (RED)', value: 'RED' },
  { label: '橙色 (ORANGE)', value: 'ORANGE' },
  { label: '中性灰 (GREY)', value: 'GREY' },
  { label: '紫罗兰 (PURPLE)', value: 'PURPLE' },
  { label: '胭脂红 (CARMINE)', value: 'CARMINE' },
  { label: '青绿 (TURQUOISE)', value: 'TURQUOISE' },
  { label: '明黄 (YELLOW)', value: 'YELLOW' },
  { label: '天蓝 (WATHET)', value: 'WATHET' },
];

export const CARD_BTN_ORIENTATION_OPTIONS: readonly SelectOption<CardButtonOrientation>[] = [
  { label: '竖向排列 (VERTICAL)', value: 'VERTICAL' },
  { label: '横向排列 (HORIZONTAL)', value: 'HORIZONTAL' },
];

export const CARD_BTN_TYPE_OPTIONS: readonly SelectOption<CardButtonType>[] = [
  { label: '默认按钮 (DEFAULT)', value: 'DEFAULT' },
  { label: '主要按钮 (PRIMARY)', value: 'PRIMARY' },
  { label: '警示按钮 (DANGER)', value: 'DANGER' },
];

export const ENABLE_STATUS_OPTIONS: readonly SelectOption<MessageBinaryFlag>[] = [
  { label: '正常', value: 0 },
  { label: '停用', value: 1 },
];

export const LOG_STATUS_OPTIONS: readonly SelectOption<MessageLogStatus>[] = [
  { label: '发送成功', value: 'SUCCESS' },
  { label: '发送失败', value: 'FAILED' },
];

export const LOG_IS_TEST_OPTIONS: readonly SelectOption<MessageBinaryFlag>[] = [
  { label: '正式发送', value: 0 },
  { label: '试发/测试', value: 1 },
];

const UNESCAPED_DOLLAR_BANG_PATTERN = /\$!\{[^}]*\}/g;
const ANY_DOLLAR_BRACE_PATTERN = /\$\{([^}]*)\}/g;

/**
 * 判断通道类型是否为协同群机器人。
 *
 * @param channelType 通道类型
 * @returns 群机器人返回 true
 */
export function isRobotChannelType(channelType?: MessageChannelType | string | null): boolean {
  return channelType === 'WECOM' || channelType === 'DINGTALK' || channelType === 'FEISHU';
}

/**
 * 判断通道类型是否允许开启平台共享兜底（仅 SMS / EMAIL）。
 *
 * @param channelType 通道类型
 * @returns 支持平台共享返回 true
 */
export function supportsPlatformShared(channelType?: MessageChannelType | string | null): boolean {
  return channelType === 'SMS' || channelType === 'EMAIL';
}

/**
 * 获取指定通道类型允许的正文体裁列表。
 *
 * @param channelType 通道类型
 * @returns 合法体裁数组
 */
export function getAllowedContentTypes(
  channelType?: MessageChannelType | string | null,
): readonly MessageContentType[] {
  if (
    channelType === 'WECOM' ||
    channelType === 'DINGTALK' ||
    channelType === 'FEISHU' ||
    channelType === 'SMS' ||
    channelType === 'EMAIL'
  ) {
    return CHANNEL_CONTENT_TYPE_MAP[channelType];
  }
  return ['TEXT'];
}

/**
 * 判断通道类型与正文体裁组合是否合法。
 *
 * @param channelType 通道类型
 * @param contentType 正文体裁
 * @returns 合法组合返回 true
 */
export function isContentTypeAllowed(
  channelType?: MessageChannelType | string | null,
  contentType?: MessageContentType | string | null,
): boolean {
  if (!contentType) {
    return false;
  }
  return getAllowedContentTypes(channelType).includes(contentType as MessageContentType);
}

/**
 * 解析通道类型展示元信息。
 *
 * @param channelType 通道类型
 * @returns 标签样式与名称
 */
export function resolveChannelTypeMeta(
  channelType?: MessageChannelType | string | null,
): TagVisualMeta {
  switch (channelType) {
    case 'WECOM':
      return { label: '企业微信', tagType: 'primary', effect: 'light' };
    case 'DINGTALK':
      return { label: '钉钉机器人', tagType: 'primary', effect: 'plain' };
    case 'FEISHU':
      return { label: '飞书机器人', tagType: 'success', effect: 'plain' };
    case 'SMS':
      return { label: '云短信', tagType: 'warning', effect: 'light' };
    case 'EMAIL':
      return { label: '电子邮件', tagType: 'info', effect: 'light' };
    default:
      return { label: String(channelType || '未知通道'), tagType: 'info', effect: 'plain' };
  }
}

/**
 * 解析正文体裁展示元信息。
 *
 * @param contentType 正文体裁
 * @returns 标签样式与名称
 */
export function resolveContentTypeMeta(
  contentType?: MessageContentType | string | null,
): TagVisualMeta {
  switch (contentType) {
    case 'TEXT':
      return { label: '纯文本', tagType: 'info', effect: 'plain' };
    case 'MARKDOWN':
      return { label: 'Markdown', tagType: 'primary', effect: 'plain' };
    case 'CARD':
      return { label: '交互卡片', tagType: 'warning', effect: 'light' };
    case 'HTML':
      return { label: 'HTML 邮件', tagType: 'success', effect: 'plain' };
    default:
      return { label: String(contentType || '未知'), tagType: 'info', effect: 'plain' };
  }
}

/**
 * 解析启用/停用状态展示元信息。
 *
 * @param status 状态值（0 正常，1 停用）
 * @returns 标签样式与名称
 */
export function resolveEnableStatusMeta(status?: MessageBinaryFlag | number | null): TagVisualMeta {
  return status === 1
    ? { label: '停用', tagType: 'info', effect: 'plain' }
    : { label: '正常', tagType: 'success', effect: 'light' };
}

/**
 * 解析发送台账状态展示元信息。
 *
 * @param status 台账状态
 * @returns 标签样式与名称
 */
export function resolveLogStatusMeta(status?: MessageLogStatus | string | null): TagVisualMeta {
  return status === 'SUCCESS'
    ? { label: '发送成功', tagType: 'success', effect: 'light' }
    : { label: '发送失败', tagType: 'danger', effect: 'light' };
}

/**
 * 解析批次发信汇总状态展示元信息。
 *
 * @param status 批次状态
 * @returns 标签样式与名称
 */
export function resolveSendStatusMeta(status?: MessageSendStatus | string | null): TagVisualMeta {
  switch (status) {
    case 'SUCCESS':
      return { label: '全部成功', tagType: 'success', effect: 'light' };
    case 'PARTIAL_SUCCESS':
      return { label: '部分成功', tagType: 'warning', effect: 'light' };
    case 'SKIPPED':
      return { label: '已跳过', tagType: 'info', effect: 'plain' };
    default:
      return { label: '发送失败', tagType: 'danger', effect: 'light' };
  }
}

/**
 * 格式化收件目标类型中文描述。
 *
 * @param receiverType 收件类型编码
 * @returns 中文描述
 */
export function resolveReceiverTypeLabel(receiverType?: string | null): string {
  switch (receiverType) {
    case 'PHONE':
      return '手机号';
    case 'EMAIL':
      return '电子邮箱';
    case 'USER_ID':
      return '系统用户';
    case 'ROBOT':
      return '群机器人';
    default:
      return receiverType || '--';
  }
}

/**
 * 生成渠道敏感凭据脱敏状态摘要标签集合（绝不含任何明文密钥）。
 *
 * @param channelType  通道类型
 * @param secretStatus 后端返回的凭据状态摘要
 * @returns 脱敏展示标签数组
 */
export function summarizeChannelSecretStatus(
  channelType: MessageChannelType,
  secretStatus?: MessageChannelSecretStatusVO | null,
): string[] {
  if (!secretStatus) {
    return ['未配置凭据'];
  }
  const items: string[] = [];
  if (isRobotChannelType(channelType)) {
    items.push(
      secretStatus.webhookUrlConfigured
        ? `Webhook: ${secretStatus.webhookUrlMasked || '已配置'}`
        : 'Webhook: 未配置',
    );
    if (channelType !== 'WECOM') {
      items.push(secretStatus.webhookSecretConfigured ? '加签密钥: 已配置' : '加签密钥: 未配置');
    }
    return items;
  }
  if (channelType === 'SMS') {
    items.push(
      secretStatus.accessKeySecretConfigured ? 'AccessKeySecret: 已配置' : 'AccessKeySecret: 未配置',
    );
    return items;
  }
  items.push(secretStatus.passwordConfigured ? 'SMTP 密码: 已配置' : 'SMTP 密码: 未配置');
  if (secretStatus.accessTokenConfigured) {
    items.push('XOAUTH2 令牌: 已配置');
  }
  return items;
}

export interface TemplateDraftValidationInput {
  titleTemplate?: string | null;
  contentTemplate: string;
  contentType: MessageContentType;
  cardConfig?: MessageCardConfig | null;
  declaredKeys: readonly string[];
}

export interface TemplateDraftValidationReport {
  valid: boolean;
  referenced: string[];
  undeclared: string[];
  unused: string[];
  nestedPaths: string[];
  unsafeSyntaxTokens: string[];
}

function collectUnsafeSyntaxTokens(text: string): string[] {
  const tokens: string[] = [];
  const bangMatches = text.match(UNESCAPED_DOLLAR_BANG_PATTERN) ?? [];
  for (const token of bangMatches) {
    tokens.push(token);
  }
  ANY_DOLLAR_BRACE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ANY_DOLLAR_BRACE_PATTERN.exec(text)) !== null) {
    const inner = (match[1] ?? '').trim();
    if (!inner || (!MESSAGE_VARIABLE_KEY_PATTERN.test(inner) && !inner.includes('.'))) {
      tokens.push(match[0]);
    }
  }
  return tokens;
}

/**
 * 结合 @atengk/core 扁平占位符校验工具扫描标题、正文与交互卡片扩展字段，阻断未声明变量、`.` 嵌套路径与 `$!{}` 裸输出语法。
 *
 * @param input 模板草稿全字段与变量声明键列表
 * @returns 聚合诊断结果
 */
export function validateTemplateDraftVariables(
  input: TemplateDraftValidationInput,
): TemplateDraftValidationReport {
  const segments: string[] = [];
  if (input.titleTemplate?.trim()) {
    segments.push(input.titleTemplate);
  }
  segments.push(input.contentTemplate ?? '');
  if (input.contentType === 'CARD' && input.cardConfig) {
    if (input.cardConfig.singleActionText) {
      segments.push(input.cardConfig.singleActionText);
    }
    if (input.cardConfig.singleActionUrl) {
      segments.push(input.cardConfig.singleActionUrl);
    }
    if (input.cardConfig.mainImageUrl) {
      segments.push(input.cardConfig.mainImageUrl);
    }
    for (const btn of input.cardConfig.buttons ?? []) {
      if (btn.text) {
        segments.push(btn.text);
      }
      if (btn.url) {
        segments.push(btn.url);
      }
    }
  }

  const combined = segments.join('\n');
  const coreValidation = validateTemplateVariables(combined, input.declaredKeys, {
    syntax: 'dollar-brace',
    allowNestedPath: false,
  });
  const nestedPaths = Array.from(
    new Set([
      ...coreValidation.nestedPaths,
      ...findNestedTemplatePaths(combined, 'dollar-brace'),
    ]),
  );
  const unsafeSyntaxTokens = Array.from(new Set(collectUnsafeSyntaxTokens(combined)));

  return {
    valid:
      coreValidation.valid &&
      nestedPaths.length === 0 &&
      unsafeSyntaxTokens.length === 0 &&
      coreValidation.undeclared.length === 0,
    referenced: coreValidation.referenced,
    undeclared: coreValidation.undeclared,
    unused: coreValidation.unused,
    nestedPaths,
    unsafeSyntaxTokens,
  };
}

/**
 * 解析逗号/分号/换行分隔的显式接收目标字符串为去重保序数组。
 *
 * @param rawText 原始文本输入
 * @returns 去重且非空白的接收目标列表
 */
export function parseExplicitReceivers(rawText: string): string[] {
  if (!rawText.trim()) {
    return [];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of rawText.split(/[\r\n,;，；]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * 格式化毫秒耗时为紧凑等宽可读字符串。
 *
 * @param durationMs 耗时毫秒
 * @returns 格式化文本或 '--'
 */
export function formatDurationMs(durationMs?: number | null): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return '--';
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)} ms`;
  }
  return `${(durationMs / 1000).toFixed(2)} s`;
}

/**
 * 安全写入剪贴板并弹出一致反馈提示。
 *
 * @param text           待复制纯文本
 * @param successMessage 成功提示文案
 * @returns 成功返回 true，失败或不支持返回 false
 */
export async function copyPlainText(text: string, successMessage: string): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) {
    return false;
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(trimmed);
      ElMessage.success(successMessage);
      return true;
    }
    ElMessage.warning('当前浏览器环境不支持自动复制，请手动选择复制');
    return false;
  } catch {
    ElMessage.warning('剪贴板写入被拒绝，请手动选择复制');
    return false;
  }
}
