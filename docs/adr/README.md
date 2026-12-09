# 架构决策记录 (Architecture Decision Records - ADR)

本目录记录 `ateng-solid-admin-web` 管理后台前端工程的关键架构决策（ADR）。

## 决策矩阵总览 (Decision Matrix)

| 编号 | 决策标题 | 状态 | 核心收益与权衡 | 关联范围 | 详细文档 |
| :---: | :--- | :---: | :--- | :--- | :---: |
| **0001** | **TailwindCSS（禁用 Preflight）+ Element Plus / 上层自有令牌混合样式架构** | 🟢 Accepted | 剥离 `theme-pro.css`，由 `tokens.css` 静态定义 Light/Dark 双主色阶并与 `initTheme`、Tailwind `@theme` 与防 FOUC 协同 | `src/styles/`、`index.html` 与全局视图 | [查看](./0001-tailwindcss-without-preflight-and-theme-pro.md) |
| **0002** | **手写强类型 `src/api/*` 契约与 `ateng-ui` 核心集成决策** | 🟢 Accepted | 12 域手写强类型 API、三单例装配、数学互斥双轨 `DictManager`（单查+批查）及后 `#373`–`#376` 组件受控接入红线 | `src/api/`、`src/utils/`、组件集成 | [查看](./0002-handwritten-typed-api-and-ateng-ui-integration.md) |
| **0003** | **方案 A 轻量 `AdminLayout` 布局壳、单源鉴权状态桥接与上下文双保险** | 🟢 Accepted | 轻量自建方案 A 布局壳 + `provide(ATENG_PRO_LAYOUT_KEY)` 复用 `AtengTabsNav`/`useTabsNav`；`useAuthStore` 共享 `useAuth` `WeakMap` 零漂移 | `src/layouts/`、`src/stores/`、`src/main.ts` | [查看](./0003-lightweight-scheme-a-admin-layout-and-state-assembly.md) |
| **0004** | **列表页上下双卡分体容器与自适应分页栏架构** | 🟢 Accepted | 检索卡与表格分页卡分体对齐（`8px` 圆角 + `1px` 细边 + `16px` 内边距）、总条数置左/控制置右、`0` 条隐藏与单页收起 `jumper`、通过 `ateng-ui#379` 下沉底座并全站收口（`dev` 放行，合 `main` 前待 npm 锁版） | `ateng-ui#379`、`src/styles/` 与全站 12 个列表页 | [查看](./0004-dual-card-table-and-adaptive-pagination.md) |
| **0005** | **检索复杂度分级单行收口与表格弹性封顶滚动架构** | 🟡 Partially Superseded | ≤3 项全宽检索默认单行展开不折叠（窄分栏与 ≥4 项保持 1 行折叠）继续生效；原 `max` 弹性封顶策略已由 **ADR-0007** 替代为桌面纯 Flex 容器满高滚动（`ateng-ui#380` 通用能力在底层继续保留） | `ateng-ui#380`、`useListTableLayout` 与全站 12 个系统列表页 | [查看](./0005-tiered-query-collapse-and-max-auto-height-table.md) |
| **0006** | **非行内表单绝对定位固定校验槽位与单行文案收口** | 🟢 Accepted | 撤销全局 `position: static` 与弹窗末行 `6px` 压缩，恢复 Element Plus `position: absolute` `20px` 固定槽位消除容器高度跳动，并收口窄列排版与偏长校验文案（不改 `ateng-ui` 底座） | `src/styles/main.css`、`/login` 与全站弹窗/抽屉表单 | [查看](./0006-stable-form-validation-slot-and-single-line-copy.md) |
| **0007** | **列表页桌面纯 Flex 满高滚动与分栏底边齐平架构** | 🟢 Accepted | 局部替代 ADR-0005 表格高度策略：接入 `ateng-ui#392`（`d883692` · `yalc` 联调），桌面横排全站 12 页 13 表切换为 `:auto-height="true"` + `auto-height-mode="fill"` 与 `h-full min-h-0` 容器链，补齐 `/system/dict` 顶部 `shrink-0` 与右侧满高空卡（移动端/堆叠态退回整页滚动，合 `main` 前待 npm 锁版） | `useListTableLayout`、全站 12 个列表页、`DictDataPanel`、`ateng-ui#392` | [查看](./0007-viewport-filled-fixed-height-table.md) |
| **0008** | **登录页全屏双栏分屏、顶部锚定与零跳动分层反馈架构** | 🟢 Accepted | 桌面端全屏双栏分屏 + 窄屏去卡片平铺，配合右栏顶部呼吸带单槽浮条、`loginOverlay` 原地接管锁定高度 `<header>`、Label 同行微标、Tab 等高辅助行、首屏防 CLS 视觉骨架与社交 `>3` 纯图标单行，实现全状态 0px 高度跳动（与 ADR-0006 互补） | `views/login/*`、`extensions/types.ts`、`ext-auth-otp`、`ext-auth-social` | [查看](./0008-fullscreen-split-login-and-zero-shift-feedback.md) |

---

## 维护准则

1. 仅在引入核心前端依赖栈、调整路由/状态/样式架构或重大协议升级时新建 ADR。
2. 局部优化在既有 ADR 中增量修订，并同步更新本索引表与 [`CONTEXT.md`](../../CONTEXT.md)。
