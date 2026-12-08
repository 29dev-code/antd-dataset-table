# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

`antd-dataset-table` 是基于 Ant Design v6 的功能增强表格组件库（npm 包，MIT）。核心能力: 批量选择（含点整行勾选）、列配置（拖拽排序 + 显隐 + 三区固定 + 列宽拖动）、自适应高度、分页、排序回调。peerDependencies: `antd>=6.0.0`、`@ant-design/icons>=5.0.0`、`react>=18.2.0`; 依赖 `@dnd-kit/core|sortable|utilities`（列设置面板拖拽, 普通依赖非 peer）。源码注释使用中文, 标点一律用半角。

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

- `index.ts` — 唯一入口, 导出 `DatasetTable` 与所有类型 (`ColumnItem`、`ColumnConfig`、`ColumnFixedType`、`SelectionConfig`、`ResizeConfig`、`ColumnSettingConfig`、`PaginationConfig`、`createIndexColumn`)。
- `DatasetTable.tsx` — 主组件(负责把各 hook 与列管线接起来)。继承 antd `TableProps` 但排除 `rowKey`/`columns`/`rowSelection`/`pagination`/`sticky`/`showSorterTooltip`/`scroll`/`tableLayout`(由组件内部接管)。
- `columns.ts` — 纯函数列管线: `toAntdColumns`(render 签名适配) / `applyColumnConfig`(顺序+显隐+宽度+固定+拖动条) / `sumColumnWidths` / `insertFillerColumn`, 以及各列宽度常量。
- `TableFooter.tsx` — 页脚(左侧选择态操作 + 右侧分页与列设置)。
- `useColumnConfig.ts` — 列配置唯一真相: 顺序 / 显隐 / 宽度 / 固定 + localStorage v2 持久化 + columns 变更时的 left-join 校正 + 分区归一化 (`normalizeColumnConfigs`)。
- `useColumnResize.ts` — 列宽拖动状态机。拖动期只写 `<col>` 的 `style.width`(表头/表体/固定列副本全同步), pointerup 才提交一次; 全局监听必须用捕获阶段。
- `ResizableHeaderCell.tsx` — 自定义表头单元格, 渲染右侧拖动条, 必须原样透传 `style`(含 `insetInlineStart` 与 `--z-offset`)。
- `ColumnSetting.tsx` — 列设置面板: 单 `DndContext` + 三个 `SortableContext`, 跨区拖动即改 `fixed`。
- `useSelection.ts` — 多选逻辑 hook (keys 为真相、record 缓存、统一 commit 通道、行点击切换)。
- `useTableHeight.ts` — 自适应高度 hook + `useTableWidth`(测量滚动容器可用宽度)。
- `rowClick.ts` — 行点击勾选的忽略规则(交互元素 / 双击 / 文本选区)。
- `style.ts` — 幂等注入的静态样式(悬停态、拖动指示线、面板 hover), 颜色基于 `currentColor`。
- `SelectedPopover.tsx` — 已选列表弹窗（逐行移除 / 全部移除）, 计数取 keys 长度。

### 核心数据流

**列的四层管线**(实现集中在 `columns.ts`): `dataColumns`（用户传入的 `ColumnItem[]`, 其中 `render` 被适配为 `{record, index}` 签名）→ `columnConfigs`（`{key, title, visible, width?, fixed?}` 数组, 顺序 + 显隐 + 宽度 + 固定, 持久化到 localStorage, key 为 `` `table-column-${name}` ``）→ `builtColumns`（按 config 顺序注入 `width` / `fixed` / `onHeaderCell` 拖动条）→ `tableColumns`（拼上 序号列 + 填充列 + 操作列）。

**分区不变量**: 配置数组的物理顺序恒等于渲染顺序, 且已按"左固定 → 不固定 → 右固定"稳定分区（antd 要求固定列连续）。三区面板只是这个数组的视图, 跨区拖动只改 `fixed` 再重新归一化。

**多选完全受控**: `selectionConfig.selectedRowKeys` 是唯一真相, 勾选变化通过 `onChange(records, keys)` 通知父组件。复选框直接渲染在序号列内(不占独立列), 且与序号二选一(靠 `data-select` 交叉淡入淡出), 关闭多选时该列只剩序号 —— 既不产生 32px 横向位移, 也不留空列; `forcedSelectMode` 时多选不可关闭, 布局恒定, 此时才额外加一列 32px 复选框列(序号列保持纯数字); `commit` 时若 keys 非空且尚未在多选模式内, 自动 `setIsSelectMode(true)`。表头全选/半选由 `pageKeys` + `selectedKeySet` 自己算(不再用 antd 的 rowSelection), `Shift` 连选用 `lastToggledKeyRef` 做锚点。点整行勾选仍限定在多选模式内。内部 `recordMapRef`（key→record）只是缓存, 用于把 keys 还原成记录给批量操作/已选弹窗; 所有入口（复选框 / 行点击 / 弹窗移除 / 全选）都走同一个 `commit(nextKeys)`。任何路径都不能裁剪 keys, 否则半选逻辑会错(跨页勾选靠 keys 全量保留, 不依赖 antd 的 preserveSelectedRowKeys)。

**列宽拖动路径**: `pointerdown` → 实测表头宽度 + 收集容器内所有 `<col>` → 拖动期 rAF 节流直写 `col.style.width`（不触发 React 渲染）→ `pointerup` 提交一次到 `columnConfigs`。

**自适应高度**: `useTableHeight` 首帧同步实测 thead/footer 真实高度（避免闪烁）, 之后 resize 事件 + ResizeObserver 触发的计算用 requestAnimationFrame 节流; 实测不到时用按 size 的估算值兜底。结果作为 `scroll.y`, 高度为 0 时退化为 `undefined`（避免容器无高度时塌陷）。同时返回 `sectionHeight`(表头 + 表体), 自动模式下通过 antd 公开的 `styles.section.minHeight` 把页脚顶到容器底部(`fillHeight`, 默认开启, 显式传 `height` 时关闭)。不要为了铺满去改 `.ant-table-body` / `.ant-spin-container` 的结构, 升级 antd 会失效。

### 演示页 (preview/)

`main.tsx` 是完整的交互式 demo: 左侧配置面板（数据量、size、功能开关、分页）, 右侧实时预览, 所有 Props 都有演示。`wideColumns` 开关会追加 12 列用于验证横向滚动 + 列固定 + 拖动; `zoneLabels` 演示自定义区域名。改库代码后用 `npm run preview` 验证。

验证脚本思路(未入库): 用 Chrome headless + CDP 派发真实鼠标事件, 断言 `col` 宽度累加 == 滚动容器 `clientWidth`、每列 `th` 宽度 == 配置宽度、跨页勾选计数、跨区拖动后 `fixed` 变化、刷新后配置恢复。

## 关键设计决策（改动时务必保持）

- **泛型保留**: 组件用 `memo` 包裹后泛型丢失, 用 `as typeof Inner` 断言保留 `RecordType` 签名（DatasetTable.tsx:402、SelectedPopover.tsx:97）。
- **ref 模式**: `useMemo` 依赖数组置空, 回调内部通过 `xxRef.current` 读最新值, 避免 memo 因 props 变化重建（ColumnSetting、SelectedPopover 的 onChange/dataSource）。
- **render 期 setState 替代 useEffect**: columns prop 变化时同步 columnConfigs, 用 render 时的 setState 而非 effect, 规避 set-state-in-effect 警告（React 自动批处理只多一次渲染）。
- **排序回调契约**: `onSortChange` 升序传 `"field"`, 降序传 `"-field"`, 取消排序传 `undefined`（DatasetTable.tsx:354）。
- **Footer 拆分**: 右侧（分页 + 列设置）抽成 `FooterRight` memo 组件, 选中项变化时不重渲染 footer 左侧区域。
- **antd 的 `render` 签名差异**: `ColumnItem.render` 接收 `{record, index}`, 与 antd 的 `(value, record, index)` 不同, 适配层只应在 columns 变化时重建。
- `ConfigProvider` theme 对象用 `useMemo` 缓存引用, 避免每次 render 新建导致 antd 重算。
- **`resizable` 是布局开关**: 开启后 `tableLayout: "fixed"` + `scroll.x` 为数值(内容宽或容器宽), 关闭时保持 `max-content` + `auto`, 与 1.0.x 行为一致。不要无条件改 `scroll.x`。
- **宽度必须精确对上**: rc-table 的 sticky 偏移由各列 `width` 累加得出, 一旦表格实际宽度不等于累加值, 浏览器会摊薄/摊厚列宽, 固定列立刻错位。因此: (a) 开启拖动时每列都要有数值宽度; (b) 计算 `scroll.x` 必须计入 antd 自动插入的选择列(32)与展开列(40, 仅当 `expandable.expandedRowRender` 存在); (c) 内容不足容器宽时补一个填充列(`FILLER_COLUMN_KEY`), 插在右固定列之前。
- **拖动期 DOM 直写是刻意的**: React 不感知对 `col.style` 的写入, 因此不会在无关重渲染时把它覆盖回去, 提交时再由 props 写正确值。拖动顺带清掉残留的 `min-width`, 否则 React 不回收会导致列收不窄。
- **全局指针监听必须用 `{ capture: true }`**: 拖动条自身对 `pointerup` 做了 `stopPropagation`(阻断排序), React 合成事件在根节点冒泡阶段执行, 会连带掐掉 window 上的冒泡监听。
- **固定列的阴影/层级不碰**: antd 用 `-fix-start-shadow-show` / `-fix-end-shadow-show` + `--z-offset` 控制, 自定义 `box-shadow` / `z-index` / `transform` 会直接打架。自定义表头单元格只允许附加拖动条, 不能丢 `style`。
- **行点击勾选走 `onRow` 合并**, 不覆盖调用方的 `onRow`; 忽略规则集中在 `rowClick.ts`(交互元素 / `detail > 1` / 文本选区 / 业务侧 `preventDefault`)。

## 代码规范

- TypeScript 严格模式, `no-explicit-any` 是 error; 组件 Props 和回调必须显式声明接口; 禁止缩写命名。
- 注释用中文书写, 但标点只用半角（如 `,`、`;`、`:`）, 不用 `，` `。`。
- 修改保持最小化, 不顺手改动无关代码。
