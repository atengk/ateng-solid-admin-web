<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElDropdown, ElDropdownItem, ElDropdownMenu, ElIcon } from 'element-plus';
import { ArrowDown, Check, Guide } from '@element-plus/icons-vue';
import type { SolidSlotContext } from '@/extensions/types';
import { normalizeLocaleCode, useSolidI18n } from '@/utils/locale';
import { useI18nRuntime } from '../composables/useI18nRuntime';

/**
 * 顶栏与登录页右上角公共语言切换器插槽（挂载于 `'login-header-right'` 与 `'header-right'`）：
 * 仅在后端声明启用 `i18n` 扩展后由宿主按需挂载，触发 5 步原地无刷新热切换。
 *
 * @author Ateng
 * @since 2026-12-17
 */
defineOptions({ name: 'I18nLocaleSwitcherSlot' });

const props = defineProps<{
  /** 由核心插槽宿主透传的只读能力上下文。 */
  context?: SolidSlotContext;
}>();

const router = useRouter();
const { t } = useSolidI18n();
const {
  currentLocale,
  enabledLanguages,
  switching,
  bootstrapI18nRuntime,
  switchLocale,
} = useI18nRuntime();

const displayOptions = computed(() => {
  if (enabledLanguages.value.length > 0) {
    return enabledLanguages.value;
  }
  return [
    {
      id: 'fallback-zh',
      localeCode: currentLocale.value,
      displayName: currentLocale.value === 'en-US' ? 'English' : '简体中文',
      englishName: currentLocale.value === 'en-US' ? 'English (US)' : 'Chinese (Simplified)',
      isDefault: true,
      sort: 1,
      status: 0 as const,
    },
  ];
});

const activeLanguageLabel = computed<string>(() => {
  const matched = displayOptions.value.find(
    item => normalizeLocaleCode(item.localeCode) === currentLocale.value,
  );
  return matched?.displayName || currentLocale.value;
});

const switcherTooltip = computed<string>(() => t('ui.i18n.switcher.tooltip', '切换语言'));

async function handleSelectLocale(command: string | number | Record<string, unknown>): Promise<void> {
  if (typeof command !== 'string' || !command.trim()) {
    return;
  }
  await switchLocale(command, router);
}

onMounted(() => {
  const metadata = props.context?.loginExtensionMetadata?.i18n;
  void bootstrapI18nRuntime(metadata);
});
</script>

<template>
  <el-dropdown
    trigger="click"
    :disabled="switching"
    placement="bottom-end"
    @command="handleSelectLocale"
  >
    <button
      type="button"
      data-testid="i18n-locale-switcher"
      :aria-label="`${switcherTooltip}（当前：${activeLanguageLabel}）`"
      :title="switcherTooltip"
      :disabled="switching"
      class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--solid-radius-md)] border border-transparent bg-transparent px-2 text-xs font-medium text-ink-regular transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:outline-none focus-visible:shadow-[var(--solid-shadow-focus)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <el-icon :size="15" aria-hidden="true">
        <Guide />
      </el-icon>
      <span class="hidden max-w-[96px] truncate sm:inline" :lang="currentLocale">
        {{ activeLanguageLabel }}
      </span>
      <el-icon :size="12" class="text-ink-muted" aria-hidden="true">
        <ArrowDown />
      </el-icon>
    </button>

    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item
          v-for="lang in displayOptions"
          :key="lang.localeCode"
          :data-testid="`i18n-locale-option-${lang.localeCode}`"
          :command="lang.localeCode"
          :disabled="switching"
        >
          <div class="flex min-w-[168px] items-center justify-between gap-3">
            <div class="flex min-w-0 items-center gap-2">
              <span
                class="truncate text-[13px]"
                :class="
                  normalizeLocaleCode(lang.localeCode) === currentLocale
                    ? 'font-semibold text-primary'
                    : 'text-ink'
                "
                :lang="lang.localeCode"
              >
                {{ lang.displayName }}
              </span>
              <span class="font-mono-data text-[11px] text-ink-muted">
                {{ lang.localeCode }}
              </span>
            </div>
            <el-icon
              v-if="normalizeLocaleCode(lang.localeCode) === currentLocale"
              :size="14"
              class="shrink-0 text-primary"
              aria-hidden="true"
            >
              <Check />
            </el-icon>
          </div>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<style scoped></style>
