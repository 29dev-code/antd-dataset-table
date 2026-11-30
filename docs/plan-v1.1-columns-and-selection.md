# antd-dataset-table v1.1 改进方案: 列宽拖动 / 列固定 / 行多选

> 基于 2026-11-30 的 src/ 现状与 antd 6.6.0 (`@rc-component/table` 1.11.1) 源码核查。
> 结论先行: 三个功能都可行, 但功能 1 和 2 有一个共同的前置阻塞 —— 当前 `scroll.x: "max-content"` 让 rc-table 强制
> `table-layout: auto`, 列宽只能当 min-width 用。不先解决这个, 拖动列宽是假的, 固定列也会在交互中出现错位。

---

## 0. 核查结论

| 功能 | 可行性 | 改动量 | 主要阻塞 |
| --- | --- | --- | --- |
| 列宽拖动 | 高 | ~350 行, 新增 3 文件 | `table-layout` 必须切 fixed; 拖动期全表重渲染会掉帧 |
| 列固定 | 中高 | ~400 行, 面板重写 | 现有拖拽库不支持跨容器; 分区与顺序必须是同一个真相 |
| 行多选点整行 | 高 | ~120 行, 重写 useSelection | 交互元素穿透、文本选区、全选半选的 keys 完整性 |

三条硬证据:

1. **antd 6.6.0 没有原生列宽拖动**。`grep -r resizable antd/es/table @rc-component/table/lib` 零命中 (社区 RFC 未合入)。必须自研, 不能指望未来版本。
2. **`x: "max-content"` 会让列宽失效**。`@rc-component/table/lib/Table.js:427-442`:

   ```js
   if (fixColumn) {
     return mergedScrollX === 'max-content' ? 'auto' : 'fixed';
   }
   ```

   只要存在固定列 (本组件的序号列 `fixed: "left"`、操作列 `fixed: "right"` 必然存在), 且 `x` 是 `max-content`, 布局就是 `auto`。`auto` 布局下 `width` 只是建议值, 浏览器按内容撑开 —— 往小拖不动, 往大拖会和邻列抢空间。
3. **固定列靠 sticky + CSS 变量定位**。`Cell/index.js:104-116` 给单元格塞 `insetInlineStart` / `insetInlineEnd` / `--z-offset` / `--z-offset-reverse`; `style/fixed.js` 用 `-fix-start-shadow-show` 控制阴影。**自定义 `components.header.cell` 必须把收到的 `style`/`className` 原样落到 `<th>` 上**, 否则固定列定位、阴影、层级全部失效。

---

## 1. 先修三个既有缺陷 (不修会直接拖垮新功能)

### 1.1 新增列在已有本地配置时永久消失
`DatasetTable.tsx:104-114` 恢复逻辑先 `parsed.filter(key in columns)` 再 `valid.length ? valid : default`。
只要 localStorage 里有一份旧配置, 后来新增的列**不在 valid 里**, 也**不会**回落到 defaultConfigs → 该列永远不渲染, 直到用户点"重置"。

修法: 以 `columns` 为准做 left-join —— 存储项优先, 缺失列补 `columnItemToConfig` 并插到其默认位置 (按 columns 顺序排在相邻列之后)。

### 1.2 `selectedRows` 由内部 Map 反查, 外部只给 keys 时丢数据
`useSelection.ts:25-31` 用 `selectedRecordMap` 反查, 查不到就 `filter` 掉。后果:
- 父组件首次传入未加载页的 key → 计数为 0, 批量操作拿到空数组;
- `onChange` 只回传 records, 父组件从 records 反推 keys → 丢一条记录 = 丢一个勾选, 且界面上还打着勾。

修法: **keys 是唯一真相**, records 只是缓存。对外 `onChange(records, keys)`, 计数用 `keys.length`, 弹窗里对无记录项显示占位。

### 1.3 `rowSelection` 对象每次勾选都换身份
`useSelection.ts:33-61` 的 `useMemo` 依赖 `selectedRecordMap` (每次勾选都是新 Map)。对象换身份 → rc-table 认为 rowSelection 变了 → 整表行重渲染, 顺带 `tableColumns` 下游也跟着抖。数据量大时点一行的体感就在这。

修法: Map 放 ref, 用 keys 的字符串签名做依赖; 回调全部用 ref 读最新值 (与项目既有的 ref 模式一致)。

---

## 2. 功能一: 列宽拖动

### 实现思路

```
pointerdown(handle) → 实测起拖宽度 → 拖动期直接改 colgroup 的 col.style.width → pointerup 提交到 state
```

1. **表头单元格**: `components.header.cell = ResizableHeaderCell`, 内部渲染原 `<th>` (透传 `style`/`className`/`colSpan`/`rowSpan`/`onClick`) + 右侧绝对定位的 handle (宽 6px, `insetInlineEnd: -3px`, hover 才显形)。
2. **起拖基线用 DOM 实测**: `th.getBoundingClientRect().width`。不要用配置里的 `width` —— 无 width 的列一开始是浏览器算的, 用配置值起拖会跳。
3. **拖动期不 setState**: 找到容器内**所有** `table > colgroup > col` (表头表体各一份, 固定列还有 FixedHolder 的副本), 按下标 `col.style.width = px` 直写。React 此刻不渲染这个子树, 直写的值不会被覆盖; 提交时再 setState, React 接管写最终值。
4. **提交**: pointerup → clamp(min, max) → 写 `width` 进 `ColumnConfig` → 持久化。双击 handle = 恢复该列默认宽度。
5. **列数对齐**: rc-table 的 colgroup 包含 selection / expand 列, 下标要算 `(selection?1:0) + (expand?1:0) + tableColumns.indexOf(col)`。

### 难点与注意事项

| 点 | 处理 |
| --- | --- |
| `table-layout` | 打开 resizable 时必须 `tableLayout: "fixed"` + `scroll.x` 为数值总和; 关闭时保持 `max-content`, 不做破坏性变更 |
| `scroll.x` 取值 | `x = max(Σ width, 容器内宽)`, 容器变宽时用 `"100%"`, 溢出时用数值。两端切换要计入 selection(32) + expand(40) 的宽度, 否则总宽算小, 列被压缩 |
| 无 width 的列 | fixed 布局下会均分剩余空间, 行为不可控 → 统一兜底 `width ?? 120`, 且首次拖动后即固化为显式值 |
| 与 sorter / filter 图标争位 | handle 必须 `onPointerDown` + `onClick` 双 `stopPropagation`, 否则一点就触发排序; 过滤图标在右侧, 建议 handle 压在 `insetInlineEnd: -3px` 跨到邻列, 并在 resizable 时给 th 加 `paddingInlineEnd: 12` |
| 横向滚动条吃掉高度 | `scroll.y` 固定时, 横向滚动条出现会压住最后一行 → 提交宽度后重算 `scroll.y` (`useTableHeight` 现有实现依赖容器尺寸变化, 这里需要显式触发一次) |
| 最小 / 最大 | 默认 `min 80 / max 800`, 支持 `getColumnMinWidth(key)` 按列覆盖 (例如"操作"列 120 起) |
| 嵌套表头 | `columns.children` 与固定/拖动天然冲突 → 检测到 children 时禁用 resizable 并 devWarn, 不做半成品 |
| 持久化 schema | `{ version: 2, columns: ColumnConfig[] }`; 读到裸数组按 v1 迁移。key 沿用 `table-column-${name}`, 避免用户已有配置丢失 |

---

## 3. 功能二: 列固定

### 核心决策: 一个数组, 不是三个数组

`ColumnConfig` 加 `fixed?: "left" | "right"`, 三区面板**只是这个数组的视图**:

```
用配置数组 (顺序 + visible + width + fixed)
        │  stable partition: 左固定 → 不固定 → 右固定
        ▼
[序号 60][左固定...][不固定...][右固定...][操作列 160]
```

理由: antd 硬要求固定列在数组两端**连续**。如果面板三区各自维护一份顺序, 就会出现"配置说第 2 列, 但它是右固定"的自相矛盾状态。分区渲染是从单一数组推导出来的, 不存第二份真相。

面板 → 数组的映射: 左区 = `filter(fixed === 'left')` 的顺序, 依次是数组里的相对顺序。跨区拖动只改两件事: `fixed` 的值 + 元素位置。

### 难点与注意事项

1. **跨容器拖拽是面板重写的唯一理由**。现有 `antd-draggable-table` 的 `DraggableTable.tsx:74-86` 是单个 `DndContext` + 单个 `SortableContext` + `restrictToVerticalAxis`, 结构上不支持跨容器。三个 `DraggableTable` 并列只会各自独立排序。
   → 改用 dnd-kit 原语 (已经是传递依赖, 但要在 package.json 里声明为直接依赖): 一个 `DndContext`, 三个 `SortableContext`, `onDragOver` 里做跨区搬运 + 改 `fixed`, `onDragEnd` 做同区 `arrayMove`。配 `DragOverlay` 避免拖动中行重新挂载闪烁。
2. **序号列 / 操作列不参与**。序号列恒 `fixed: left` 且在第一位, 用户左固定列必须排在它之后; 操作列恒 `fixed: right` 且在最后一位。两段固定列拼接后仍然连续, 所以不冲突 —— 但要求组装顺序严格是 `[序号][左区][中区][右区][操作]`, 不能把用户列插到序号列之前。
3. **阴影 / 层级全部交给 antd, 一行自定义 CSS 都不要写**。v6 已用 `-fix-start-shadow-show` / `-fix-end-shadow-show` 按滚动位置控制, 自定义 `box-shadow` 或给 th 加 `z-index`/`transform` 会直接打架 (transform 会破坏 sticky 的层叠上下文)。
4. **隐藏列留在原区**, 只降透明度 + 复选框不勾。若把隐藏列挪出区, 重新显示时位置会跑。
5. **右侧固定区不要包含"操作列"**, 否则出现"用户右固定列 + 操作列"两段白色背景在视觉上断开 (中间会有 1px 缝)。保持操作列单独追加。
6. **固定列必须有显式 width**。没 width 的固定列在 fixed 布局下宽度会随内容抖动, 结合 resize 后一定给兜底值。
7. **RTL**: 只用 `insetInlineStart/End`, 不写 `left/right`。antd 已处理, 我们不要破坏。
8. **全部列被固定时的表现**: 无横向溢出 → 无滚动 → 不显示阴影 (antd 的 absScroll 判定), 这是对的, 但要在文档里说明"固定只在溢出时可见"。
9. **左侧固定列过多会压缩可视区**。给面板一个提示: 左区列宽之和接近容器宽度时给出警示 (可选, 不做也行)。

---

## 4. 功能三: 行多选 (点整行勾选)

### 实现思路

antd 没有内置行点击选中 (文档明确指向自定义)。用 `onRow` 组合实现, 但**不能另起一套状态**, 必须汇入同一个 commit 通道:

```
checkbox.onChange ─┐
行点击           ├→ commit(nextKeys) → 解析 records → 写缓存 → onChange(records, keys)
弹窗移除         │
全选 / 半选      ┘
```

### 难点与注意事项

| 点 | 处理 |
| --- | --- |
| 交互元素穿透 | 行内按钮/链接/复选框/展开图标/输入框的点击**不能**切换选中。判 `event.target.closest('a,button,input,textarea,select,label,[role="button"],.ant-checkbox-wrapper,.ant-table-row-expand-icon,.ant-table-cell-fix-right')`; 再留一个逃生口: 业务侧 `onClick` 里 `preventDefault()` 即阻止整行勾选 |
| 文本选区 | 用户拖选文字想复制时不该勾选 → `window.getSelection()?.toString()` 非空则忽略 |
| 双击 / 右键 | `event.detail > 1` 忽略 (双击进编辑的场景) |
| 用户自己的 onRow | 必须合并而不是覆盖: `{...userOnRow?.(record, i), onClick: 组合函数}`, 且先调用户回调 |
| 全选 / 半选 | antd 算得是对的 (`hooks/useSelection.js`: `checkedCurrentAll = recordKeys.every(k => keySet.has(k))`), 前提是 `selectedRowKeys` 是**全量** (含跨页)。我们任何一条路径都不能裁剪 keys |
| 与列固定交叉 | 多选列在多列左固定 + 横向滚动时会被推出视野 → `rowSelection.fixed: true` (仅在 `isSelectMode` 且列宽总和溢出时开启), 顺序变为 `[复选框][展开][序号][左区]` |
| 与展开行交叉 | 展开图标在行首, 已由 closest 排除; 但"点整行展开"是另一个需求, 不要顺手做 |
| 受控契约 | `onChange(records, keys)` 增加第二参 (向后兼容)。父组件应以 keys 为真相 |
| 关闭多选 | 现有 `handleCloseSelectMode` 清 keys + 清缓存 + 通知 `onChange([])`, 保持 |

---

## 5. 交叉影响矩阵

| | 列宽拖动 | 列固定 | 行多选 |
| --- | --- | --- | --- |
| **列宽拖动** | — | 固定列必须有显式 width; 调宽左固定列后后续 sticky offset 由 antd 重算, 但阴影状态可能滞后一帧, 提交后主动派发一次容器 scroll 事件兜底 | 无直接耦合; 行高不变 |
| **列固定** | 见左 | — | 复选框列应一起固定, 否则滚动时被推出; 左固定列数影响可视区宽度 |
| **行多选** | 无 | 点固定列上的行也要能勾选 (操作列除外) | — |

统一影响点: 三者都会改 `tableColumns` 的组装结果, 因此组装必须集中在一处 (`useColumnConfig` + 一个 `buildTableColumns` 纯函数), 别散在 3 个 useMemo 里。

---

## 6. API 草案

```ts
export interface ColumnConfig {
  key: string;
  title: string;
  visible: boolean;
  width?: number;
  fixed?: "left" | "right";
}

export interface ResizeConfig {
  minWidth?: number;                              // 默认 80
  maxWidth?: number;                              // 默认 800
  getColumnMinWidth?: (key: string) => number | undefined;
  onResizeEnd?: (widths: Record<string, number>) => void;
}

export interface ColumnSettingConfig {
  zoneLabels?: { left?: string; normal?: string; right?: string };  // 区域名自定义
  allowFixed?: boolean;                            // 默认 true
  allowResize?: boolean;                           // 默认跟随 resizable
}

// 新增 props
resizable?: boolean | ResizeConfig;                 // 默认 false, 关闭时行为与 1.0.7 完全一致
columnSettingConfig?: ColumnSettingConfig;

// SelectionConfig 追加
rowClickSelect?: boolean;                           // 默认 false
ignoreRowClickSelector?: string;                    // 追加到默认忽略列表
onChange?: (records: RecordType[], keys: React.Key[]) => void;  // 第二参向后兼容
```

版本: `1.0.7 → 1.1.0`。理由: 全是新增能力; 唯一行为变化 (切 fixed 布局) 在 `resizable` 开关之后, 老用户升级无感。

---

## 7. 文件结构

```
src/
  DatasetTable.tsx        编排 (变薄, 只做组装)
  useColumnConfig.ts      单一真相: 顺序/显隐/宽度/固定 + 归一化 + 持久化 v2 + 迁移
  buildTableColumns.ts    纯函数: 分区 → 拼序号/操作列 → 注入 resize/宽度
  useColumnResize.ts      拖动状态机 (DOM 直写 + 提交)
  ResizableHeaderCell.tsx 自定义表头单元格
  ColumnSetting.tsx       三区面板 (DndContext)
  ColumnZoneList.tsx      单区列表 + 行 (SortableContext)
  useSelection.ts         重写: commit 通道 + 行点击 + keys 真相
  types.ts
```

---

## 8. 实施阶段

| 阶段 | 内容 | 说明 |
| --- | --- | --- |
| P0 | 修 1.1 / 1.2 / 1.3 三个缺陷, 抽 `useColumnConfig` | 无 UI 变化, 但后续功能都站在它上面 |
| P1 | 列宽拖动 + 持久化 + `tableLayout` 切换 | 独立可交付; 开关默认关闭 |
| P2 | 列固定 + 三区面板 + 跨区拖拽 | 依赖 P1 的 width 兜底 |
| P3 | 行点击多选 + 全选半选修正 | 依赖 P0 的 commit 通道 |
| P4 | preview demo (三开关 + 20 列宽表演示) + README/README_EN 更新 | 验收靠它 |

每阶段独立提交, 便于回滚。

---

## 9. 明确不做 (划边界)

- 嵌套表头 (`columns.children`) 的拖动与固定;
- 虚拟滚动 (与 sticky 固定列、可变行高冲突, 不是这次的范围);
- 列宽"自适应内容"自动计算;
- 行点击展开 (与行点击勾选互斥, 想都别想同时做);
- 列固定的键盘 / 无障碍操作面板 (只做鼠标拖拽)。

---

## 10. 验收清单

1. 拖动 100 行 × 12 列时 Performance 面板无 long task; 拖动结束才写 localStorage。
2. 刷新后顺序 / 显隐 / 宽度 / 固定全部保留; 代码里给 `columns` 新增一列 → 立刻出现, 不需要点重置。
3. 左固定 3 列 + 右固定 2 列 + 横向溢出: 滚动到中间时左右阴影只在边界出现, 行 hover 高亮不穿透固定列。
4. 点行勾选 / 点行内按钮不勾选 / 拖选文本不勾选 / 双击不勾选。
5. 跨页勾选 3 条 → 回第 1 页, 表头半选; 全选当前页 → 计数 = 3 + 当页数; 取消全选 → 只剩当页之前那 3 条。
6. 父组件直接 `setSelectedRowKeys(['999'])` (不存在于当前数据) → 计数为 1, 不崩, 弹窗显示占位。
