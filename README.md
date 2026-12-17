<p align="center">
  <h1 align="center">antd-dataset-table</h1>
  <p align="center">基于 Ant Design 的功能增强表格组件，内置批量选择、列配置、列宽拖动、列固定、自适应高度等能力。</p>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/antd-dataset-table"><img src="https://img.shields.io/npm/v/antd-dataset-table" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/antd-dataset-table"><img src="https://img.shields.io/npm/dm/antd-dataset-table" alt="npm downloads" /></a>
  <a href="https://github.com/29dev-code/antd-dataset-table/blob/master/LICENSE"><img src="https://img.shields.io/npm/l/antd-dataset-table" alt="license" /></a>
  <a href="https://github.com/29dev-code/antd-dataset-table"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs Welcome" /></a>
</p>

中文 | [English](https://github.com/29dev-code/antd-dataset-table/blob/master/README_EN.md)

---

## 安装

```bash
npm install antd-dataset-table
```

## 在线演示

[antd-dataset-table demo](https://demo.29dev.cn/antd-dataset-table/)

## 依赖要求

| 依赖              | 版本     |
| ----------------- | -------- |
| react             | >=18.2.0 |
| react-dom         | >=18.2.0 |
| antd              | >=6.0.0  |
| @ant-design/icons | >=5.0.0  |

> 列设置面板的拖拽依赖 `@dnd-kit`，已作为本包的普通依赖内置，无需额外安装。

## 使用示例

```tsx
import { DatasetTable } from "antd-dataset-table";
import type { ColumnItem } from "antd-dataset-table";

interface User {
  id: number;
  name: string;
  age: number;
  address: string;
}

const columns: ColumnItem<User>[] = [
  { key: "id", title: "ID", dataIndex: "id", width: 80, sorter: true },
  { key: "name", title: "姓名", dataIndex: "name", width: 120 },
  { key: "age", title: "年龄", dataIndex: "age", width: 80, sorter: true },
  { key: "address", title: "地址", dataIndex: "address" },
];

function App() {
  const [users, setUsers] = useState<User[]>([]);

  return (
    <DatasetTable<User>
      name="users-table"
      rowKey="id"
      columns={columns}
      dataSource={users}
      paginationConfig={{
        page: 1,
        pageSize: 15,
        totalCount: users.length,
        onChange: (page, pageSize) => console.log(page, pageSize),
      }}
    />
  );
}
```

### 完整功能示例

```tsx
<DatasetTable<User>
  name="users-table"
  rowKey="id"
  columns={columns}
  dataSource={users}
  loading={false}
  size="middle"
  resizable={{ minWidth: 80, maxWidth: 600 }}
  columnSettingConfig={{
    zoneLabels: { left: "左固定", normal: "不固定", right: "右固定" },
  }}
  expandable={{
    expandedRowRender: (record) => <div>{record.name} 的详情</div>,
  }}
  rowActionRender={(record) => <a>查看</a>}
  selectionConfig={{
    displayColumnKeys: ["id", "name"],
    selectedRowKeys,
    rowClickSelect: true,
    batchActionRender: (records) => <button>批量删除</button>,
    // keys 是唯一真相(含跨页未加载的记录), records 只用于批量操作
    onChange: (records, keys) => {
      setSelectedRowKeys(keys);
      setSelectedItems(records);
    },
  }}
  paginationConfig={{
    page: 1,
    pageSize: 15,
    totalCount: total,
    pageSizeOptions: [20, 50, 100],
    onChange: (page, pageSize) => fetchData(page, pageSize),
  }}
  extraActionRender={() => <button>新增</button>}
  onSortChange={(sortKey) => fetchSortedData(sortKey)}
/>
```

## 列宽拖动与列固定

两者都由列设置面板 / 表头操作驱动，状态统一存在 `ColumnConfig`（顺序 + 显隐 + 宽度 + 固定）里，并持久化到 localStorage（key 为 `table-column-${name}`，schema v2，旧版本裸数组配置会自动迁移）。

**列宽拖动**（`resizable`）

- 拖表头右边界调整宽度，拖动过程只改 DOM（不触发 React 渲染），松手才提交一次状态，100 行表格也不掉帧。
- 双击拖动条复位该列宽度；拖动中按 `Esc` 取消。
- 宽度受 `minWidth` / `maxWidth` 约束，未声明宽度的列按 120px 兜底（`fixed` 布局下宽度必须确定）。
- 开启后表格为 `tableLayout: "fixed"`，且 `scroll.x` 按"列宽总和 vs 容器宽度"精确计算；列宽总和不足时自动补一个不可见的填充列，保证列的实际渲染宽度与配置完全一致（否则固定列的 sticky 偏移会错位）。

**列固定**（面板内拖拽）

- 面板分三个区域：左固定 / 不固定 / 右固定（区域名可通过 `columnSettingConfig.zoneLabels` 自定义）。
- 把列从一个区域拖到另一个区域即改变其固定状态，区域内拖动改变顺序。
- 渲染顺序恒为 `[选择列][展开列][序号][左固定...][不固定...][右固定...][操作列]`，满足 antd 对固定列必须连续的要求。
- 固定列的阴影与层级完全交给 antd（`-fix-start-shadow-show` / `-fix-end-shadow-show` + `--z-offset`），组件未额外覆盖，不支持自定义阴影样式。

**操作列**（`rowActionRender`）

- 操作列由组件内部生成，不在 `columns` 里、也不参与列设置面板。
- 对齐方式固定为表头居中、表体靠左（多行操作按钮数量不同时左侧对齐更整齐），不随 `align` 变化。
- 宽度默认按当前页的实际内容量出来（内容包在 `.dts-action-inner` 里收缩到内容宽度，量出后回填列宽并加单元格内边距），限制在 72–480px；需要固定宽度时传 `actionColumnWidth`。
- 自适应是按当前页渲染内容计算的，不同页操作按钮数量不同时列宽会跟着变；需要稳定宽度请显式传 `actionColumnWidth`。

**兼容性说明**：未开启 `resizable` 时，`scroll.x` 仍为 `max-content`、布局仍为 `auto`，行为与 1.0.x 完全一致。

## API

`DatasetTableProps` 继承 `TableProps`（排除了 `rowKey`、`columns`、`rowSelection`、`pagination`、`sticky`、`showSorterTooltip`、`scroll`、`tableLayout`），因此 antd Table 的标准属性（`loading`、`size`、`bordered`、`expandable`、`locale` 等）可直接使用。`scroll` 与 `tableLayout` 由组件根据容器尺寸和列宽自动计算，`showSorterTooltip` 内部固定为 `false`。

> 性能提示: `columns`、`dataSource`、`selectionConfig` 等引用类型建议用 `useMemo` 保持引用稳定, 避免父组件每次渲染都触发列配置与选中状态重建。

### DatasetTableProps

| 属性                | 类型                                | 默认值 | 说明                                                                                            |
| ------------------- | ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| `name`              | `string`                            | —      | 表格标识，用于 localStorage 列配置持久化。同名表格共享列配置                                    |
| `rowKey`            | `keyof RecordType`                  | `"id"` | 行唯一标识字段（必为 RecordType 的有效 key）                                                    |
| `columns`           | `ColumnItem<RecordType>[]`          | —      | 数据列配置（必填）                                                                              |
| `dataSource`        | `RecordType[]`                      | —      | 数据源（必填）                                                                                  |
| `selectionConfig`   | `SelectionConfig<RecordType>`       | —      | 多选配置，传入后表格底部显示多选操作栏                                                          |
| `rowActionRender`   | `(record: RecordType) => ReactNode` | —      | 操作列渲染函数，返回操作列内容                                                                  |
| `actionColumnWidth` | `number`                            | —      | 操作列宽度。不传时按当前页内容自适应（72–480px），传数值则固定宽度                              |
| `paginationConfig`  | `PaginationConfig`                  | —      | 分页配置，传入后表格底部显示分页组件                                                            |
| `extraActionRender` | `() => ReactNode`                   | —      | 底部左侧额外操作渲染，位于多选按钮区域                                                          |
| `onSortChange`      | `(sortKey?: string) => void`        | —      | 排序变更回调，`sortKey` 格式为 `"field"`（升序）或 `"-field"`（降序），`undefined` 表示取消排序 |
| `height`            | `number`                            | —      | 固定表格滚动区高度（`scroll.y`），不传时按容器实际高度自动计算                                  |
| `fillHeight`        | `boolean`                           | `true` | 自动高度模式下让表格铺满容器并把页脚顶到底部；显式传 `height` 时不生效                          |
| `resizable`         | `boolean \| ResizeConfig`           | `false` | 开启列宽拖动（拖表头右边界，双击复位）。开启后表格切换为 `tableLayout: "fixed"`                |
| `columnSettingConfig` | `ColumnSettingConfig`             | —      | 列设置面板配置（区域名称、是否允许固定）                                                        |

### ResizeConfig

| 属性                | 类型                                        | 默认值 | 说明                                     |
| ------------------- | ------------------------------------------- | ------ | ---------------------------------------- |
| `minWidth`          | `number`                                    | `80`   | 全局最小列宽                             |
| `maxWidth`          | `number`                                    | `800`  | 全局最大列宽                             |
| `getColumnMinWidth` | `(key: string) => number \| undefined`      | —      | 按列覆盖最小宽度                         |
| `onResizeEnd`       | `(widths: Record<string, number>) => void`  | —      | 列宽提交回调（拖动结束 / 双击复位 / 重置） |

### ColumnSettingConfig

| 属性         | 类型                                                          | 默认值 | 说明                                      |
| ------------ | ------------------------------------------------------------- | ------ | ----------------------------------------- |
| `zoneLabels` | `{ left?: string; normal?: string; right?: string }`          | —      | 三个固定区域的自定义名称                  |
| `allowFixed` | `boolean`                                                     | `true` | 关闭后面板退化为单列排序列表，不能调固定 |

### ColumnItem

| 属性        | 类型                                                                      | 默认值 | 说明                                      |
| ----------- | ------------------------------------------------------------------------- | ------ | ----------------------------------------- |
| `key`       | `string`                                                                  | —      | 列唯一标识（必填）                        |
| `title`     | `string`                                                                  | —      | 列标题                                    |
| `dataIndex` | `string \| string[]`                                                      | —      | 数据字段                                  |
| `width`     | `number`                                                                  | —      | 列宽度（px）                              |
| `sorter`    | `boolean`                                                                 | —      | 是否可排序                                |
| `hidden`    | `boolean`                                                                 | —      | 是否默认隐藏（可通过列配置面板显示）      |
| `headerAlign` | `"left" \| "right" \| "center"`                                         | —      | 表头对齐，默认靠左                        |
| `bodyAlign` | `"left" \| "right" \| "center"`                                           | —      | 表体对齐，默认靠左                        |
| `fixed`     | `"left" \| "right"`                                                       | —      | 固定列                                    |
| `render`    | `({ record, index }: { record: RecordType; index: number }) => ReactNode` | —      | 自定义渲染，不传时按 `dataIndex` 取值显示 |

> 继承 antd `ColumnType` 的所有其他属性（除 `key`、`title`、`dataIndex`、`render`、`align` 外），如 `filters`、`onFilter`、`ellipsis` 等均可使用。
>
> 对齐不再使用 antd 的 `align`（它同时作用于表头与表体），改为 `headerAlign` / `bodyAlign` 两个字段分别设置，都不传时按靠左渲染。

### SelectionConfig

| 属性                | 类型                                   | 默认值  | 说明                                                                            |
| ------------------- | -------------------------------------- | ------- | ------------------------------------------------------------------------------- |
| `displayColumnKeys` | `string[]`                             | —       | 已选面板中展示的列 key（必填）                                                  |
| `selectedRowKeys`   | `React.Key[]`                          | —       | 选中行 key 列表（必填）, 始终受控: 由外部传入, 勾选变化通过 `onChange` 回调更新 |
| `batchActionRender` | `(records: RecordType[]) => ReactNode` | —       | 批量操作按钮渲染                                                                |
| `onChange`          | `(records: RecordType[], keys: React.Key[]) => void` | —       | 选中项变更回调, `keys` 为唯一真相                         |
| `forcedSelectMode`  | `boolean`                              | `false` | 是否强制开启多选模式, 为 true 时多选不可关闭                                    |
| `rowClickSelect`    | `boolean`                              | `true`  | 多选模式下点击整行切换勾选, 传 `false` 关闭(行内按钮/链接/复选框/展开图标不触发) 
| `ignoreRowClickSelector` | `string`                          | —       | 追加到默认忽略列表的 CSS 选择器, 命中元素点击不勾选                              |

**复选框并入序号列**: 多选开启时该列原地切换成复选框(序号与复选框不并存, 交叉淡入淡出), 关闭后切回序号 —— 列数与列宽全程不变, 所以切换模式不会让表格跳动, 也不会留下空列。表头复选框可全选当前页, 按住 `Shift` 点击可连选一段; 勾选任意行会自动进入多选模式并在底部展开批量操作栏。多选模式下默认点击整行即可切换勾选(`rowClickSelect` 默认 `true`, 传 `false` 关闭), 仍限定在多选模式内, 避免浏览时误选。

`forcedSelectMode: true` 时多选不可关闭、布局恒定, 因此会额外给一列(32px, 固定在左)专门放复选框, 序号列保持纯数字 —— 此时是 `[复选框][序号]` 两列。

底部「已选择 N 项」弹窗不设固定宽度: 由展示列内容自动撑开, 列多时变宽; 最大宽度为 `min(960px, calc(100vw - 48px))`, 超出后在弹窗内横向滚动。

### PaginationConfig

| 属性              | 类型                                       | 默认值                 | 说明             |
| ----------------- | ------------------------------------------ | ---------------------- | ---------------- |
| `page`            | `number \| string`                         | `1`                    | 当前页码         |
| `pageSize`        | `number \| string`                         | `15`                   | 每页条数         |
| `totalCount`      | `number`                                   | —                      | 数据总数（必填） |
| `pageSizeOptions` | `number[]`                                 | `[10,15,20,30,50,100]` | 每页条数可选项   |
| `onChange`        | `(page: number, pageSize: number) => void` | —                      | 页码变更回调     |

### 导出类型

| 导出                | 说明                                 |
| ------------------- | ------------------------------------ |
| `DatasetTable`      | 表格组件                             |
| `DatasetTableProps` | 表格 Props 类型                      |
| `ColumnItem`        | 列配置类型                           |
| `ColumnConfig`      | 列配置状态类型（ColumnSetting 使用） |
| `ColumnFixedType`   | 列固定状态类型（`"left" \| "right"`） |
| `SelectionConfig`   | 多选配置类型                         |
| `ResizeConfig`      | 列宽拖动配置类型                     |
| `ColumnSettingConfig` | 列设置面板配置类型                 |
| `createIndexColumn` | 生成序号列的工厂函数(已选弹窗等处复用) |
| `PaginationConfig`  | 分页配置类型                         |

## 更新日志

### 1.2.0

- 新增 `fillHeight`：自动高度下表格铺满容器、页脚贴底，显式 `height` 时不生效。
- 修复空态占位行底边横线。
- `style.ts` 移除 antd 内部类名依赖。

完整记录见 [CHANGELOG.md](./CHANGELOG.md)。

## 本地开发

```bash
git clone https://github.com/29dev-code/antd-dataset-table.git
cd antd-dataset-table
npm install

npm run dev         # 监听构建
npm run build       # 生产构建
npm run preview     # 启动预览
```

## 许可证

MIT © 29dev
