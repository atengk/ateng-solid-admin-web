<script setup lang="ts">
import { ElConfigProvider } from 'element-plus';
import { provideAtengLocale } from '@atengk/element-plus';
import { currentAtengLocale, currentElementLocale } from '@/utils/locale';

/**
 * 管理后台根组件：统一挂载 Element Plus 与 `@atengk/element-plus` 响应式语言包配置及顶层路由视图容器。
 *
 * @author Ateng
 * @since 2026-11-19
 */
provideAtengLocale(currentAtengLocale);
</script>

<template>
  <el-config-provider :locale="currentElementLocale">
    <router-view />
  </el-config-provider>
</template>

<style scoped></style>
