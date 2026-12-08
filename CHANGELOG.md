# Changelog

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
