<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { ElAlert, ElButton, ElForm, ElFormItem, ElIcon, ElInput, ElResult, ElSkeleton } from 'element-plus';
import { Lock } from '@element-plus/icons-vue';
import { resolveContextualErrorMessage } from '@/utils/http';
import {
  getPublicScreenMeta,
  getPublicScreenSnapshot,
  issuePublicScreenWsTicket,
  unlockPublicScreen,
} from '../api/screenPublic';
import type { PublicScreenMetaVO, PublicScreenUnlockVO } from '../api/types';
import ScreenRuntimeStage from '../components/ScreenRuntimeStage.vue';
import { useScreenLiveStream } from '../composables/useScreenLiveStream';
import {
  computeScreenPollIntervalMs,
  extractErrorCode,
  extractLockoutSeconds,
  isScreenUnavailableCode,
  normalizeScreenSchema,
  resolveScreenUnavailableMessage,
  SCREEN_ERROR_CODES,
} from '../screenHelper';

/**
 * 公开免登录受控投屏终端页（/screen/share/:shareToken）：
 * 严格遵循 meta -> unlock 两步解锁协议与零 gridstack 只读舞台；
 * 无口令自动静默解锁，有口令展示深色玻璃态解锁卡与 429 防爆破锁定倒计时；
 * 收到 4002 踢断或停播态立即清空只读凭证、停止重连并展示停播提示。
 *
 * @author Ateng
 * @since 2026-12-12
 */
defineOptions({ name: 'ExtScreenPublicShare' });

const route = useRoute();
const liveStream = useScreenLiveStream();

const loadingMeta = ref<boolean>(true);
const unlocking = ref<boolean>(false);
const meta = ref<PublicScreenMetaVO | null>(null);
const unlockedData = ref<PublicScreenUnlockVO | null>(null);
const shareAccessToken = ref<string>('');
const passcodeInput = ref<string>('');
const unlockErrorMessage = ref<string>('');
const lockoutRemainingSeconds = ref<number>(0);
const fatalUnavailableMessage = ref<string>('');

let lockoutTimer: ReturnType<typeof setInterval> | null = null;

const shareToken = computed<string>(() => String(route.params.shareToken ?? '').trim());

const normalizedSchema = computed(() =>
  normalizeScreenSchema(unlockedData.value?.schema),
);

const isUnavailable = computed(
  () =>
    Boolean(fatalUnavailableMessage.value) || liveStream.connectionState.value === 'unavailable',
);

const unavailableDescription = computed(
  () =>
    liveStream.unavailableMessage.value ||
    fatalUnavailableMessage.value ||
    '该投屏分享已下线、撤销或超过有效期',
);

const lockoutBannerText = computed(() => {
  const secs = lockoutRemainingSeconds.value;
  if (secs <= 0) {
    return '';
  }
  const mins = Math.floor(secs / 60);
  const remSecs = secs % 60;
  return mins > 0
    ? `口令错误次数过多，请在 ${mins} 分 ${remSecs} 秒后再试`
    : `口令错误次数过多，请在 ${remSecs} 秒后再试`;
});

function clearLockoutTimer(): void {
  if (lockoutTimer !== null) {
    clearInterval(lockoutTimer);
    lockoutTimer = null;
  }
}

function startLockoutCountdown(seconds: number): void {
  clearLockoutTimer();
  lockoutRemainingSeconds.value = Math.max(1, Math.trunc(seconds));
  lockoutTimer = setInterval(() => {
    if (lockoutRemainingSeconds.value <= 1) {
      lockoutRemainingSeconds.value = 0;
      clearLockoutTimer();
      return;
    }
    lockoutRemainingSeconds.value -= 1;
  }, 1000);
}

async function performUnlock(passcode?: string): Promise<void> {
  if (!shareToken.value || unlocking.value || lockoutRemainingSeconds.value > 0) {
    return;
  }
  unlocking.value = true;
  unlockErrorMessage.value = '';
  try {
    const unlocked = await unlockPublicScreen(
      shareToken.value,
      passcode ? { passcode } : {},
    );
    const token = unlocked.shareAccessToken;
    shareAccessToken.value = token;
    unlockedData.value = unlocked;
    clearLockoutTimer();
    lockoutRemainingSeconds.value = 0;

    const cleanSchema = normalizeScreenSchema(unlocked.schema);
    await liveStream.start({
      groupId: unlocked.groupId,
      realtimeEnabled: unlocked.realtimeEnabled,
      wsPath: unlocked.wsPath || '/public/ext/screen/ws',
      pollIntervalMs: computeScreenPollIntervalMs(cleanSchema),
      initialWsTicket: unlocked.wsTicket,
      fetchSnapshot: () => getPublicScreenSnapshot(shareToken.value, shareAccessToken.value),
      issueWsTicket: () => issuePublicScreenWsTicket(shareToken.value, shareAccessToken.value),
      onPublished: async () => {
        const refreshed = await unlockPublicScreen(
          shareToken.value,
          passcodeInput.value.trim() ? { passcode: passcodeInput.value.trim() } : {},
        );
        shareAccessToken.value = refreshed.shareAccessToken;
        unlockedData.value = refreshed;
        await liveStream.refreshSnapshot();
      },
    });
  } catch (error) {
    const code = extractErrorCode(error);
    if (code === SCREEN_ERROR_CODES.PASSCODE_LOCKED || code === 429) {
      startLockoutCountdown(extractLockoutSeconds(error));
      unlockErrorMessage.value = '连续输错口令触发保护锁定';
      return;
    }
    if (code === SCREEN_ERROR_CODES.PASSCODE_INVALID) {
      unlockErrorMessage.value = '查看口令不正确，请核对后重试';
      return;
    }
    if (isScreenUnavailableCode(code)) {
      shareAccessToken.value = '';
      unlockedData.value = null;
      fatalUnavailableMessage.value = resolveScreenUnavailableMessage(code);
      return;
    }
    unlockErrorMessage.value = resolveContextualErrorMessage(error, '解锁投屏失败，请稍后重试');
  } finally {
    unlocking.value = false;
  }
}

async function initSharePage(): Promise<void> {
  if (!shareToken.value) {
    fatalUnavailableMessage.value = '投屏链接参数无效';
    loadingMeta.value = false;
    return;
  }
  loadingMeta.value = true;
  fatalUnavailableMessage.value = '';
  try {
    const loadedMeta = await getPublicScreenMeta(shareToken.value);
    meta.value = loadedMeta;
    if (!loadedMeta.passcodeRequired) {
      await performUnlock();
    }
  } catch (error) {
    const code = extractErrorCode(error);
    fatalUnavailableMessage.value = resolveScreenUnavailableMessage(
      code,
      resolveContextualErrorMessage(error, '加载投屏分享信息失败'),
    );
  } finally {
    loadingMeta.value = false;
  }
}

function handlePasscodeSubmit(): void {
  const trimmed = passcodeInput.value.trim();
  if (!trimmed) {
    unlockErrorMessage.value = '请输入投屏查看口令';
    return;
  }
  void performUnlock(trimmed);
}

onMounted(() => {
  void initSharePage();
});

onBeforeUnmount(() => {
  clearLockoutTimer();
  shareAccessToken.value = '';
  liveStream.stop();
});
</script>

<template>
  <div
    v-if="loadingMeta"
    class="flex h-screen w-screen items-center justify-center bg-[#070b14] p-8"
  >
    <el-skeleton :rows="5" animated class="max-w-md" />
  </div>

  <div
    v-else-if="isUnavailable"
    data-testid="screen-share-unavailable-state"
    class="share-dark-backdrop flex h-screen w-screen items-center justify-center p-6"
  >
    <div class="share-glass-card w-full max-w-md rounded-[var(--solid-radius-lg)] border p-6 text-center">
      <el-result
        icon="warning"
        title="投屏已停播或链接已失效"
        :sub-title="unavailableDescription"
      />
    </div>
  </div>

  <ScreenRuntimeStage
    v-else-if="unlockedData && shareAccessToken"
    :screen-name="unlockedData.screenName"
    :schema="normalizedSchema"
    :metrics-map="liveStream.metricsByWidgetKey.value"
    :connection-state="liveStream.connectionState.value"
    :last-updated-at="liveStream.lastUpdatedAt.value"
    :snapshot-loading="!liveStream.snapshotLoaded.value"
    mode-badge="公开投屏"
    @refresh="liveStream.refreshSnapshot"
  />

  <div
    v-else
    class="share-dark-backdrop flex h-screen w-screen items-center justify-center p-6"
  >
    <div
      data-testid="screen-share-passcode-form"
      class="share-glass-card w-full max-w-md rounded-[var(--solid-radius-lg)] border p-7"
    >
      <div class="mb-5 flex flex-col items-center text-center">
        <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[rgba(56,189,248,0.35)] bg-[rgba(56,189,248,0.12)] text-[#38bdf8]">
          <el-icon :size="22"><Lock /></el-icon>
        </div>
        <h1 class="m-0 text-lg font-semibold text-white">
          {{ meta?.screenName || '受控实时大屏' }}
        </h1>
        <p class="mt-1 mb-0 text-xs text-slate-300">
          {{ meta?.shareName ? `分享入口：${meta.shareName} · 请输入查看口令解锁` : '请输入查看口令解锁投屏视图' }}
        </p>
      </div>

      <el-alert
        v-if="lockoutRemainingSeconds > 0"
        data-testid="screen-share-lockout-alert"
        type="error"
        :closable="false"
        show-icon
        class="mb-4"
        :title="lockoutBannerText"
      />

      <el-alert
        v-else-if="unlockErrorMessage"
        data-testid="screen-share-passcode-error"
        type="warning"
        :closable="false"
        show-icon
        class="mb-4"
        :title="unlockErrorMessage"
      />

      <el-form @submit.prevent="handlePasscodeSubmit">
        <el-form-item>
          <el-input
            v-model="passcodeInput"
            data-testid="screen-share-passcode-input"
            type="password"
            show-password
            size="large"
            maxlength="64"
            :disabled="unlocking || lockoutRemainingSeconds > 0"
            placeholder="请输入投屏查看口令"
            @keyup.enter="handlePasscodeSubmit"
          />
        </el-form-item>

        <el-button
          data-testid="screen-share-unlock-btn"
          type="primary"
          size="large"
          class="w-full"
          :loading="unlocking"
          :disabled="lockoutRemainingSeconds > 0"
          @click="handlePasscodeSubmit"
        >
          {{ lockoutRemainingSeconds > 0 ? `已锁定 (${lockoutRemainingSeconds}s)` : '解锁进入大屏' }}
        </el-button>
      </el-form>
    </div>
  </div>
</template>

<style scoped>
.share-dark-backdrop {
  color-scheme: dark;
  color: #f8fafc;
  background: radial-gradient(circle at 50% 25%, #0f172a 0%, #070b14 75%);
}

.share-glass-card {
  background-color: rgba(15, 23, 42, 0.82);
  border-color: rgba(148, 163, 184, 0.24);
  backdrop-filter: blur(14px);
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.45);
}
</style>
