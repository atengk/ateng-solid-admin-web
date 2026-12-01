# ADR-0007: 列表页桌面纯 Flex 满高滚动与分栏底边齐平架构

- **状态**：`Accepted`（局部替代 [ADR-0005](./0005-tiered-query-collapse-and-max-auto-height-table.md) 的表格高度策略，保留 `ADR-0005` 检索分级单行决策及 [ADR-0004](./0004-dual-card-table-and-adaptive-pagination.md) 自适应分页规则；上游 [`ateng-ui#392`](https://github.com/atengk/ateng-ui/issues/392) 已于 `dev` 提交 `d883692` 闭环、`Frontend CI #46632211197` 全绿并经本地 `yalc` 刷新接入，`dev` 分支放行提交，合入 `main` 前待 npm 锁版）
- **日期**：2026-12-01
- **作者**：Ateng
- **关联范围**：[`useListTableLayout.ts`](../../src/composables/useListTableLayout.ts)、全站 12 个系统列表页（13 张 `<AtengTable>`）、[`DictDataPanel.vue`](../../src/views/system/dict/components/DictDataPanel.vue) 与上游 [`ateng-ui#392`](https://github.com/atengk/ateng-ui/issues/392)

---

## 1. 背景

在平行管理端 `ateng-solid-admin-web-vben`（基于 `<Page auto-content-height>` / `<ColPage auto-content-height>` 与 `VxeGrid height: 'auto'`）正式落地并开展双端体验对比后，自研端此前在 [ADR-0005](./0005-tiered-query-collapse-and-max-auto-height-table.md) 采纳的 `autoHeightMode="max"` 弹性封顶方案暴露出三处视觉与对齐落差，同时过渡切回 `autoHeightMode="fixed"` 时也存在底座 JS 视口算术的演进边界：

1. **双管理端视觉基线割裂**：VBen 端全站列表页面卡片与表格始终撑满视口剩余高度、分页栏稳定锚定在卡片底端；自研端原 `max` 模式下表格随当前页行数上下伸缩，在 1~5 条数据或筛选条件变动时底边参差不齐，整体视觉不如铺满态稳重工整。
2. **分栏页面左右底边不齐平**：在 `/system/user`（左栏部门树 `h-full` 撑满 vs 右栏用户表随行数收缩）与 `/system/dict`（左栏字典类型表 vs 右栏明细表行数不同，且未选中字典类型时直接渲染裸 `<AtengEmpty>`）中，左右两侧卡片高度频繁错落，破坏分栏对称秩序。
3. **JS `fixed` 算术测算与纯 CSS Flex 对比**：虽然 `autoHeightMode="fixed"` 可通过 `window.innerHeight - anchorRect.top` 快速恢复铺满，但遇到顶栏/横幅/页签高度变化、`<KeepAlive>` 失活态缩放或容器边距叠加时仍依赖 JS 算术校准；经向底座提报 [`ateng-ui#392`](https://github.com/atengk/ateng-ui/issues/392) 并在上游落地纯 CSS Flex 容器满高模式 `autoHeightMode="fill"`（同步补齐顶偏监听与 `onActivated` `doLayout()` 校准），自研端可与 VBen 端实现 1:1 对等的纯 Flex 满高架构。

---

## 2. 备选方案对比

### 2.1 列表桌面高度模式

| 维度 | 方案 A：桌面纯 Flex 容器满高 `fill`（采纳） | 方案 B：JS 算术定高 `fixed`（首版过渡） | 方案 C：弹性封顶 `max`（替代） | 方案 D：关闭自适应整页滚动（否决） |
| :--- | :--- | :--- | :--- | :--- |
| **桌面横排表现** | 消费 `AtengTable` `auto-height-mode="fill"`（`<el-table height="100%">`）配合外层 `h-full min-h-0` Flex 容器链，工具栏、表头、分页栏与分栏底边 **0px 误差齐平**，停用多余 JS 高度算术 | 通过 JS 测量 `window.innerHeight - anchorRect.top` 撑满视口；存在祖先边距与动态横幅偏移重算成本 | 少数据时卡片随内容收缩，在常规列表与分栏页出现左右/页面切换底边高低参差 | 大数据量或树表展开时表头、工具栏与分页栏随 `<main>` 滚出视口 |
| **窄屏 / 堆叠适配** | 移动端（`<768px`）及 `/system/user`（`<960px`）、`/system/dict`（`<1120px`）上下堆叠态自动切回 `:auto-height="false"` 与自然高度容器（撤除 `h-full min-h-0`），退回整页自然滚动 | 同左 | 同左 | 全尺寸整页滚动，桌面端丢失固定表头与固定分页 |
| **改造成本与底座边界** | 遵循 Zero Workaround 在 [`ateng-ui#392`](https://github.com/atengk/ateng-ui/issues/392)（`d883692`）完成底座能力下沉，上层统一由 `useListTableLayout` 导出 `pageContainerClass` 与 `'fill'` 契约 | 无需改底座，但长期仍受 `top` 算术边界牵制 | 需在各分栏视图各自做高度同步补丁且无法解决单列表格高度跳变 | 需业务侧自行写 `sticky` 表头/分页补丁 |

### 2.2 空态分页栏策略

| 维度 | 方案 A：延续 ADR-0004 自适应分页（采纳） | 方案 B：空态强展 `共 0 条` 分页栏（否决） |
| :--- | :--- | :--- |
| **空态渲染** | `total === 0` 时自动隐藏底部分页栏，由 `AtengTable` 满高表体区域自动补齐该高度并垂直居中展示 `AtengEmpty`；单页保留总条数与页容量且隐藏 `jumper` | 无数据时底部仍占用空白禁用态分页条，卡片信息冗余 |

---

## 3. 核心决策

1. **全站 12 页 13 表统一桌面纯 CSS Flex 容器满高（`auto-height-mode="fill"`）**：
   - 将 [`useListTableLayout.ts`](../../src/composables/useListTableLayout.ts) 导出的 `TABLE_AUTO_HEIGHT_MODE` 设为 `'fill'`、`tableAutoHeight` 收敛为 `ComputedRef<boolean>`（桌面横排 `true`、堆叠态 `false`），并新增导出 `pageContainerClass: ComputedRef<string>`（桌面横排返回 `'flex h-full min-h-0 flex-col gap-3'`，移动端/堆叠态返回 `'flex flex-col gap-3'`）；保留导出 `TABLE_AUTO_HEIGHT_OFFSET = 16` 供按需使用 `'fixed'`/`'max'` 模式复用；
   - 桌面横排态下，10 个单栏列表页 `<section>` 统一绑定 `:class="pageContainerClass"`、`/system/user` 右栏 `#second` 面板（`user-table-pane`）同步在非堆叠态附加 `h-full min-h-0`、`/system/dict` 左栏保持 `h-full min-h-0`，使 `AdminLayout <main>` ➔ 页面/分栏容器 ➔ `AtengTable`（`.at-table--auto-height-fill` + `height="100%"`）构成完整 Flex 高度链，借助 `ateng-ui#392` `onActivated` 自动触发 `ElTable.doLayout()` 保持 `<KeepAlive>` 切回对齐；
   - 移动端（`<768px`）与分栏垂直堆叠态下，`tableAutoHeight` 返回 `false` 且撤除 `h-full min-h-0`，退回整页自然滚动。
2. **分栏顶部条防压缩与空态满高卡片补齐**：
   - 改造 [`DictDataPanel.vue`](../../src/views/system/dict/components/DictDataPanel.vue)：为选中字典类型顶部提示条追加 `shrink-0`，防止与下方 `flex: 1 1 auto` 的 `.at-table--auto-height-fill` 竞争纵高时被压缩；在 `!selectedType` 时包裹为统一样式令牌（`rounded-[var(--solid-radius-lg)] border border-border bg-surface p-6`）的卡片容器（桌面横排 `min-h-0 flex-1` 与左侧类型表底部齐平，堆叠态回落 `min-h-[240px]`）。
3. **空态分页与检索分级保持不变**：
   - 继续严格执行 [ADR-0004](./0004-dual-card-table-and-adaptive-pagination.md)（`total === 0` 自动收起分页栏、单页收起 `jumper`）与 [ADR-0005](./0005-tiered-query-collapse-and-max-auto-height-table.md) 的检索复杂度分级单行收口策略（≤3 项全宽页平铺展开不折叠，窄分栏与 ≥4 项保留 1 行折叠）。
4. **底座联动与发版锁版边界**：
   - 上游通用增强 [`ateng-ui#392`](https://github.com/atengk/ateng-ui/issues/392) 已合入 `ateng-ui` `dev`（提交 `d883692`，`Frontend CI #46632211197` 全绿），按 [foundation-first-gate.md](../agents/foundation-first-gate.md) 通过 `pnpm pack + yalc publish --push --replace` 刷新本地联调包后在 `admin-web` `dev` 接入交付，合入 `main` 与正式发版前待 `ateng-ui` 发布递进 npm 正式版并还原锁版。

---

## 4. 下游影响

- 已同步更新 [`CONTEXT.md`](../../CONTEXT.md)（词条更新为「**表格视口铺满滚动 (Viewport-Filled Table)**」）、[ADR-0005](./0005-tiered-query-collapse-and-max-auto-height-table.md)（标注 `Partially Superseded`）、[ADR 索引](./README.md)、[`styling-and-ateng-ui.md`](../agents/styling-and-ateng-ui.md)、[`README.md`](../../README.md) 与 [`llms.txt`](../../llms.txt)；
- 根仓同步更新了总览交互 PRD `00-overview-and-ux-standards.md` §3.2 与 `foundation-enhancements-checklist.md`（`U16` 补充说明、`U22` 登记上游 `dev` 已闭环与本地 `yalc` 刷新状态）；
- 上层契约单测 [`ListTableLayout.spec.ts`](../../tests/components/ListTableLayout.spec.ts) 已同步对齐 `fill` 模式、`ElTable :height="'100%'"`、`.at-table--auto-height-fill`、10 页/分栏 `h-full min-h-0` 容器链、`DictDataPanel` `shrink-0` 顶部条与满高空态卡验证。
