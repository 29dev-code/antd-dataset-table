# Changelog

## 1.5.0

### 行为变化

- **`rowClickSelect` 默认值由 `false` 改为 `true`**（行为变更）：多选模式下点击整行即可切换勾选，仍限定在多选模式内，浏览态不会触发；传 `rowClickSelect: false` 可关闭。升级注意：若通过 `onRow.onClick` 做导航/打开详情且未显式传该属性，进入多选模式后点击整行会同时触发勾选，请补传 `rowClickSelect: false`。
- 已选弹窗不再固定 480px 宽度：改为内容自适应（`width: max-content`），最大宽度 `min(960px, calc(100vw - 48px))`，列多时自动变宽，超出上限后弹窗内横向滚动；高度行为不变（`minHeight: 160` 与表体 `scroll.y: 320`）。

### 修复

- 列宽拖动条 `z-index` 由 4 调整为 1，低于 antd 固定列层级（最右固定列为 3），横向滚动后鼠标停在固定列上不再命中被盖住列的拖动条。

## 1.4.0

### 新增

- `ColumnItem.headerAlign` / `ColumnItem.bodyAlign`：表头与表体分别设置对齐方式，不传时都按靠左渲染。

### 行为变化

- **移除 `ColumnItem.align`**（破坏性）：改用 `headerAlign` / `bodyAlign`；运行期即使传了 `align` 也会被忽略，两者都不传时表头表体都靠左。
- 操作列对齐改为表头居中、表体靠左（此前表头表体都居中），多行按钮数量不同时左侧对齐更整齐。

### 内部

- 抽出 `withCellAlign`：把表头 / 表体对齐落成单元格 `style.textAlign` 并清掉 `align`，序号列、选择列、操作列等内部列共用同一套实现。

## 1.3.0

### 新增

- `actionColumnWidth` 属性：显式指定操作列宽度。

### 行为变化

- 操作列宽度不再写死 160px：默认按当前页实际渲染内容测量后回填（限制在 72–480px），内容少时列变窄、内容多时完整展示；需要旧行为传 `actionColumnWidth={160}`。
- 操作列内容包了一层 `.dts-action-inner`（`inline-block` + `nowrap`），用于量取真实内容宽度；内容不再被列宽挤压折行。

### 内部

- 新增 `useActionColumnWidth`：`useLayoutEffect` 中读取 `.dts-action-inner` 的实际宽度 + 单元格内边距，差值 ≤1px 不提交，避免更新循环。

## 1.2.0

### 新增

- `fillHeight` 属性（默认 `true`）：自动高度模式下让表格外框铺满容器，并把页脚顶到容器底部；显式传 `height` 时自动关闭。
- 预览页新增 `pageSize` 切换（10 / 15 / 20 / 30 / 50 / 100）。

### 修复

- 空态占位行不再绘制底边，避免定高后表格中间出现一条横线。
- `style.ts` 移除对 antd 内部类名的依赖，改用组件自有类（`.dtable-header-cell`、`.dts-checkbox`），降低 antd 升级风险。

### 行为变化

- 自动高度表格默认铺满容器、页脚贴底；需要保持旧行为时传 `fillHeight={false}`。

### 内部

- `useTableHeight` 额外返回 `sectionHeight`（表头 + 表体），并观察页脚尺寸变化；通过 antd 公开的 `styles.section.minHeight` 实现页脚贴底，不修改 antd 内部 DOM 结构。
