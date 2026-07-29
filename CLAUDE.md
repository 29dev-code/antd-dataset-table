# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

`antd-dataset-table` 是基于 Ant Design v6 的功能增强表格组件库（npm 包，MIT）。核心能力: 批量选择、列配置（拖拽排序 + 显隐）、自适应高度、分页、排序回调。peerDependencies: `antd>=6.0.0`、`@ant-design/icons>=5.0.0`、`antd-draggable-table>=1.0.7`、`react>=18.2.0`。源码注释使用中文, 标点一律用半角。

## 常用命令

```bash
npm run dev          # 监听构建库产物 (vite build --watch), 输出到 dist/
npm run build        # 生产构建: vite 库构建 + tsc 生成 .d.ts 声明 (emitDeclarationOnly)
npm run preview      # 启动演示页 vite dev server (vite.config.preview.ts, root 为 preview/)
npm run build:preview # 构建演示页并输出到 /var/www/demo.29dev.cn/antd-dataset-table
npm run lint         # eslint (--max-warnings 0, 有 warning 即失败)
npm run format       # prettier 格式化 src/ 和 preview/
npm run typecheck    # tsc --noEmit
```

项目没有测试框架。发布流程是 `npm publish`（`prepublishOnly` 自动先跑 `npm run build`），`files` 白名单只发 `dist/`、`README.md`、`LICENSE`。

## 架构

构建分为两部分: `src/` 是库本体（vite lib 模式构建，external 掉 react/antd 等 peer deps），`preview/` 是演示页（独立 vite 配置，直接 import `../src`）。

### 库本体 (src/)

- `index.ts` — 唯一入口, 导出 `DatasetTable` 与所有类型 (`ColumnItem`、`ColumnConfig`、`SelectionConfig`、`PaginationConfig`、`createIndexColumn`)。
- `DatasetTable.tsx` — 主组件。继承 antd `TableProps` 但排除 `rowKey`/`columns`/`rowSelection`/`pagination`/`sticky`/`showSorterTooltip`/`scroll`（由组件内部接管）。
- `types.ts` — 类型定义与转换函数 (`columnItemToConfig`、`createIndexColumn`)。
- `useSelection.ts` — 多选逻辑 hook (受控选中状态、跨页 key→record 累积、开关控制)。
- `useTableHeight.ts` — 自适应高度 hook。
- `ColumnSetting.tsx` — 列配置弹窗（拖拽排序 + 显隐复选框）。
- `SelectedPopover.tsx` — 已选列表弹窗（逐行移除 / 全部移除）。

### 核心数据流

**列的三层管线**: `dataColumns`（用户传入的 `ColumnItem[]`, 其中 `render` 被适配为 `{record, index}` 签名）→ `columnConfigs`（`{key, title, visible}` 数组, 顺序 + 显隐, 持久化到 localStorage, key 为 `` `table-column-${name}` ``）→ `tableColumns`（按 config 过滤排序后, 首尾拼上 序号列 + 操作列）。

**多选完全受控**: `selectionConfig.selectedRowKeys` 由外部传入, 勾选变化通过 `onChange` 通知父组件。内部用 `selectedRecordMap`（key→record 的 Map）累积跨页选中数据（`preserveSelectedRowKeys: true`, 因为 antd 的 onChange 第二参只含当前页记录）, 父组件更新 keys 后组件再从 Map 或 dataSource 恢复记录。整段逻辑收敛在 `useSelection.ts` 中。

**自适应高度**: `useTableHeight` 首帧同步实测 thead/footer 真实高度（避免闪烁）, 之后 resize 事件 + ResizeObserver 触发的计算用 requestAnimationFrame 节流; 实测不到时用按 size 的估算值兜底。结果作为 `scroll.y`, 高度为 0 时退化为 `undefined`（避免容器无高度时塌陷）。

### 演示页 (preview/)

`main.tsx` 是完整的交互式 demo: 左侧配置面板（数据量、size、功能开关、分页）, 右侧实时预览, 所有 Props 都有演示。改库代码后用 `npm run preview` 验证。

## 关键设计决策（改动时务必保持）

- **泛型保留**: 组件用 `memo` 包裹后泛型丢失, 用 `as typeof Inner` 断言保留 `RecordType` 签名（DatasetTable.tsx:402、SelectedPopover.tsx:97）。
- **ref 模式**: `useMemo` 依赖数组置空, 回调内部通过 `xxRef.current` 读最新值, 避免 memo 因 props 变化重建（ColumnSetting、SelectedPopover 的 onChange/dataSource）。
- **render 期 setState 替代 useEffect**: columns prop 变化时同步 columnConfigs, 用 render 时的 setState 而非 effect, 规避 set-state-in-effect 警告（React 自动批处理只多一次渲染）。
- **排序回调契约**: `onSortChange` 升序传 `"field"`, 降序传 `"-field"`, 取消排序传 `undefined`（DatasetTable.tsx:354）。
- **Footer 拆分**: 右侧（分页 + 列设置）抽成 `FooterRight` memo 组件, 选中项变化时不重渲染 footer 左侧区域。
- **antd 的 `render` 签名差异**: `ColumnItem.render` 接收 `{record, index}`, 与 antd 的 `(value, record, index)` 不同, 适配层只应在 columns 变化时重建。
- `ConfigProvider` theme 对象用 `useMemo` 缓存引用, 避免每次 render 新建导致 antd 重算。

## 代码规范

- TypeScript 严格模式, `no-explicit-any` 是 error; 组件 Props 和回调必须显式声明接口; 禁止缩写命名。
- 注释用中文书写, 但标点只用半角（如 `,`、`;`、`:`）, 不用 `，` `。`。
- 修改保持最小化, 不顺手改动无关代码。
