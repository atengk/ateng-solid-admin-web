import { BusinessException, type Result } from '@atengk/core';
import { adminHttpClient } from '@/utils/http';

/**
 * 邮箱/短信验证码登录扩展模块 API 契约与限流错误解析工具。
 *
 * @author Ateng
 * @since 2026-12-07
 */

/**
 * 验证码发送与认证通道字面量。
 */
export type OtpChannel = 'sms' | 'email';

/**
 * 验证码发送冷却错误码（与后端 SolidExtAuthOtpResultCode.OTP_SEND_COOLDOWN 对齐）。
 */
export const OTP_ERROR_SEND_COOLDOWN = 112005;

/**
 * 发送登录验证码请求载荷（POST /admin/ext/auth-otp/send）。
 */
export interface SendOtpRequest {
  /**
   * 通道类型（sms 或 email）
   */
  channel: OtpChannel;
  /**
   * 接收目标（11 位手机号或邮箱地址）
   */
  target: string;
  /**
   * 多租户模式下用户选择的租户编码
   */
  tenantCode?: string;
  /**
   * 图形验证码流水键（后端开启图形验证码时必传）
   */
  captchaKey?: string;
  /**
   * 图形验证码输入内容（后端开启图形验证码时必传）
   */
  captchaCode?: string;
}

/**
 * 发送登录验证码成功响应视图对象。
 */
export interface SendOtpVO {
  /**
   * 脱敏接收目标展示串
   */
  maskedTarget: string;
  /**
   * 验证码有效时长（秒）
   */
  expireSeconds: number;
  /**
   * 重发冷却倒计时（秒）
   */
  resendCooldownSeconds: number;
}

/**
 * 112005 发送冷却异常携带的结构化剩余秒数载体。
 */
export interface OtpCooldownDetailVO {
  /**
   * 剩余冷却等待秒数
   */
  retryAfterSeconds: number;
}

/**
 * 从发送接口抛出的 BusinessException 中提取 112005 冷却剩余秒数。
 *
 * @param error 捕获到的异常对象
 * @returns 若为 112005 且包含有效正秒数则返回向上取整后的秒数，否则返回 undefined
 */
export function extractRetryAfterSeconds(error: unknown): number | undefined {
  if (!(error instanceof BusinessException) || error.code !== OTP_ERROR_SEND_COOLDOWN) {
    return undefined;
  }
  const causeResult = error.cause as Result<Partial<OtpCooldownDetailVO>> | undefined;
  const rawSeconds = causeResult?.data?.retryAfterSeconds;
  if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds <= 0) {
    return undefined;
  }
  return Math.max(1, Math.ceil(rawSeconds));
}

/**
 * 匿名申请发送登录一次性验证码（短信/邮箱）。
 *
 * @param data 发码通道、目标、可选租户编码与图形验证码凭据
 * @returns 脱敏目标、有效期与重发冷却秒数
 */
export async function sendOtpCode(data: SendOtpRequest): Promise<SendOtpVO> {
  return adminHttpClient.post<SendOtpVO, SendOtpRequest>('/admin/ext/auth-otp/send', data);
}
