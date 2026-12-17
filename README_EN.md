<p align="center">
  <h1 align="center">antd-dataset-table</h1>
  <p align="center">A feature-rich data table component for Ant Design, with batch selection, column configuration, resizable & fixed columns, and auto-height support.</p>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/antd-dataset-table"><img src="https://img.shields.io/npm/v/antd-dataset-table" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/antd-dataset-table"><img src="https://img.shields.io/npm/dm/antd-dataset-table" alt="npm downloads" /></a>
  <a href="https://github.com/29dev-code/antd-dataset-table/blob/master/LICENSE"><img src="https://img.shields.io/npm/l/antd-dataset-table" alt="license" /></a>
  <a href="https://github.com/29dev-code/antd-dataset-table"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs Welcome" /></a>
</p>

English | [中文](https://github.com/29dev-code/antd-dataset-table/blob/master/README.md)

---

## Installation

```bash
npm install antd-dataset-table
```

## Demo

[Online demo](https://demo.29dev.cn/antd-dataset-table/)

## Peer Dependencies

| Package           | Version  |
| ----------------- | -------- |
| react             | >=18.2.0 |
| react-dom         | >=18.2.0 |
| antd              | >=6.0.0  |
| @ant-design/icons | >=5.0.0  |

> Column setting drag-and-drop relies on `@dnd-kit`, bundled as a regular dependency. No extra install needed.

## Usage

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
  { key: "name", title: "Name", dataIndex: "name", width: 120 },
  { key: "age", title: "Age", dataIndex: "age", width: 80, sorter: true },
  { key: "address", title: "Address", dataIndex: "address" },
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

### Full Example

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
    zoneLabels: { left: "Fixed left", normal: "Free", right: "Fixed right" },
  }}
  expandable={{
    expandedRowRender: (record) => <div>Details for {record.name}</div>,
  }}
  rowActionRender={(record) => <a>View</a>}
  selectionConfig={{
    displayColumnKeys: ["id", "name"],
    selectedRowKeys,
    rowClickSelect: true,
    batchActionRender: (records) => <button>Batch Delete</button>,
    // `keys` is the source of truth (including rows not loaded yet); `records` is for batch actions only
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
  extraActionRender={() => <button>Add</button>}
  onSortChange={(sortKey) => fetchSortedData(sortKey)}
/>
```

## Resizable & Fixed Columns

Both features are driven by the header handle and the column setting panel. All state lives in a single `ColumnConfig` array (order + visibility + width + fixed) and is persisted to localStorage (`table-column-${name}`, schema v2; legacy bare-array configs are migrated automatically).

**Resizing** (`resizable`)

- Drag the right edge of a header cell. During the drag only the DOM is touched (no React render), and a single state commit happens on pointer-up — a 100-row table stays smooth.
- Double-click the handle to reset that column, press `Esc` to cancel.
- Widths are clamped by `minWidth` / `maxWidth`; columns without a declared width fall back to 120px.
- Once enabled the table uses `tableLayout: "fixed"` and computes `scroll.x` from the sum of widths. When the sum is smaller than the container, an invisible filler column is appended so that rendered widths match the configured ones exactly (otherwise sticky offsets of fixed columns drift).

**Fixed columns** (drag inside the panel)

- The panel has three zones: fixed left / not fixed / fixed right (names configurable via `columnSettingConfig.zoneLabels`).
- Dropping a column into another zone changes its fixed state; reordering inside a zone changes the order.
- Render order is always `[selection][expand][index][left][normal][right][action]`, which satisfies antd's requirement that fixed columns stay contiguous.
- Shadows and stacking are left entirely to antd (`-fix-start-shadow-show` / `--z-offset`); no custom shadow styles are applied.

**Action column** (`rowActionRender`)

- The action column is generated internally — it is not part of `columns` and does not appear in the column panel.
- Alignment is fixed: header centered, body left-aligned (keeps buttons tidy when rows have different button counts); it does not follow `align`.
- Its width is measured from the current page content (content is wrapped in `.dts-action-inner`, which shrinks to content width) and clamped to 72–480px; pass `actionColumnWidth` to pin a fixed width.
- Measurement is per current page, so the width follows the rendered buttons; pin `actionColumnWidth` if you need a stable width across pages.

**Compatibility**: with `resizable` disabled, `scroll.x` stays `max-content` and the layout stays `auto` — identical to 1.0.x.

## API

`DatasetTableProps` extends `TableProps` (with `rowKey`, `columns`, `rowSelection`, `pagination`, `sticky`, `showSorterTooltip`, `scroll`, and `tableLayout` omitted). All standard antd Table props (`loading`, `size`, `bordered`, `expandable`, `locale`, etc.) work as usual. `scroll` and `tableLayout` are auto-calculated from container size and column widths, and `showSorterTooltip` is forced to `false`.

> Performance note: keep `columns`, `dataSource`, `selectionConfig` references stable with `useMemo` to avoid rebuilding column configs and selection state on every parent render.

### DatasetTableProps

| Prop                | Type                                | Default | Description                                                                                                 |
| ------------------- | ----------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| `name`              | `string`                            | —       | Table identifier for localStorage column config persistence. Tables with the same name share column configs |
| `rowKey`            | `string`                            | `"id"`  | Unique row key field                                                                                        |
| `columns`           | `ColumnItem<RecordType>[]`          | —       | Column definitions (required)                                                                               |
| `dataSource`        | `RecordType[]`                      | —       | Data source (required)                                                                                      |
| `selectionConfig`   | `SelectionConfig<RecordType>`       | —       | Batch selection config. When provided, a multi-select toolbar appears in the footer                         |
| `rowActionRender`   | `(record: RecordType) => ReactNode` | —       | Render function for the action column                                                                       |
| `actionColumnWidth` | `number`                            | —       | Action column width. Omitted = auto-fit to current page content (72–480px); a number pins it                 |
| `paginationConfig`  | `PaginationConfig`                  | —       | Pagination config. When provided, pagination appears in the footer                                          |
| `extraActionRender` | `() => ReactNode`                   | —       | Extra action rendered at the footer left, alongside the multi-select button area                            |
| `onSortChange`      | `(sortKey?: string) => void`        | —       | Sort change callback. Format: `"field"` (asc), `"-field"` (desc), `undefined` (no sort)                     |
| `height`            | `number`                            | —       | Set a fixed scroll area height (`scroll.y`). When omitted, it is auto-computed from the container height    |
| `fillHeight`        | `boolean`                           | `true`  | In auto-height mode, fills the container and pins the footer to the bottom. Ignored when `height` is set      |
| `resizable`         | `boolean \| ResizeConfig`           | `false` | Enable column resizing (drag the header's right edge, double-click to reset). Switches the table to `tableLayout: "fixed"` |
| `columnSettingConfig` | `ColumnSettingConfig`             | —       | Column setting panel config (zone labels, whether fixed state can be changed)                              |

### ResizeConfig

| Property            | Type                                       | Default | Description                                              |
| ------------------- | ------------------------------------------ | ------- | -------------------------------------------------------- |
| `minWidth`          | `number`                                   | `80`    | Global minimum column width                              |
| `maxWidth`          | `number`                                   | `800`   | Global maximum column width                              |
| `getColumnMinWidth` | `(key: string) => number \| undefined`     | —       | Per-column minimum width override                        |
| `onResizeEnd`       | `(widths: Record<string, number>) => void` | —       | Called after widths are committed (drag end / reset)     |

### ColumnSettingConfig

| Property     | Type                                                 | Default | Description                                                    |
| ------------ | ---------------------------------------------------- | ------- | -------------------------------------------------------------- |
| `zoneLabels` | `{ left?: string; normal?: string; right?: string }` | —       | Custom names for the three fixed zones                         |
| `allowFixed` | `boolean`                                            | `true`  | When `false`, the panel degrades to a single sortable list     |

### ColumnItem

| Prop        | Type                                                                      | Default | Description                                                                    |
| ----------- | ------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `key`       | `string`                                                                  | —       | Unique column identifier (required)                                            |
| `title`     | `string`                                                                  | —       | Column header text                                                             |
| `dataIndex` | `string \| string[]`                                                      | —       | Data field path                                                                |
| `width`     | `number`                                                                  | —       | Column width in pixels                                                         |
| `sorter`    | `boolean`                                                                 | —       | Whether the column is sortable                                                 |
| `hidden`    | `boolean`                                                                 | —       | Whether the column is hidden by default (can be shown via column config panel) |
| `headerAlign` | `"left" \| "right" \| "center"`                                         | —       | Header alignment, defaults to left                                             |
| `bodyAlign` | `"left" \| "right" \| "center"`                                           | —       | Body alignment, defaults to left                                               |
| `fixed`     | `"left" \| "right"`                                                       | —       | Fixed column                                                                   |
| `render`    | `({ record, index }: { record: RecordType; index: number }) => ReactNode` | —       | Custom render. Falls back to `dataIndex` value when not provided               |

> Inherits all other antd `ColumnType` properties (except `key`, `title`, `dataIndex`, `render`, `align`), such as `filters`, `onFilter`, `ellipsis`, etc.
>
> Alignment does not use antd's `align` (which hits header and body at once). Use `headerAlign` / `bodyAlign` instead; both default to left.

### SelectionConfig

| Prop                | Type                                   | Default | Description                                                                                              |
| ------------------- | -------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `displayColumnKeys` | `string[]`                             | —       | Column keys to display in the selection panel (required)                                                 |
| `selectedRowKeys`   | `React.Key[]`                          | —       | Selected row keys (required). Fully controlled: passed from outside, updated via the `onChange` callback |
| `batchActionRender` | `(records: RecordType[]) => ReactNode` | —       | Batch action button render                                                                               |
| `onChange`          | `(records: RecordType[], keys: React.Key[]) => void` | —       | Selection change callback; `keys` is the source of truth                 |
| `forcedSelectMode`  | `boolean`                              | `false` | Force selection mode on; when `true`, selection cannot be closed                                         |
| `rowClickSelect`    | `boolean`                              | `true`  | Click a row to toggle selection in selection mode; pass `false` to disable (buttons/links/checkboxes/expand icons are ignored) |
| `ignoreRowClickSelector` | `string`                          | —       | Extra CSS selector appended to the default ignore list                                                   |

**Checkboxes live inside the index column**: when selection is on, that cell swaps the row number for a checkbox (never both), and swaps back when selection is off — column count and widths never change, so toggling the mode neither shifts the table nor leaves an empty gutter. The header checkbox selects the current page, `Shift`-click selects a range, and checking any row enters selection mode automatically. In selection mode clicking a row toggles it by default (`rowClickSelect` defaults to `true`, pass `false` to disable) and stays gated on selection mode to avoid accidental selection while browsing.

With `forcedSelectMode: true` selection can never be closed, so the layout is stable by definition — in that case a dedicated 32px checkbox column is added and the index column keeps plain numbers (`[checkbox][index]`).

The "Selected N items" popover defaults to 480px wide and expands with the number and widths of columns listed in `displayColumnKeys` (capped at the viewport width), so many columns no longer require horizontal scrolling.

### PaginationConfig

| Prop              | Type                                       | Default                | Description                   |
| ----------------- | ------------------------------------------ | ---------------------- | ----------------------------- |
| `page`            | `number \| string`                         | `1`                    | Current page number           |
| `pageSize`        | `number \| string`                         | `15`                   | Page size                     |
| `totalCount`      | `number`                                   | —                      | Total record count (required) |
| `pageSizeOptions` | `number[]`                                 | `[10,15,20,30,50,100]` | Page size selector options    |
| `onChange`        | `(page: number, pageSize: number) => void` | —                      | Page change callback          |

### Exported Types

| Export              | Description                                      |
| ------------------- | ------------------------------------------------ |
| `DatasetTable`      | The table component                              |
| `DatasetTableProps` | Table props type                                 |
| `ColumnItem`        | Column definition type                           |
| `ColumnConfig`      | Column config state type (used by ColumnSetting) |
| `SelectionConfig`   | Multi-select config type                         |
| `ColumnFixedType`   | Column fixed state type (`"left" \| "right"`)     |
| `ResizeConfig`      | Column resize config type                        |
| `ColumnSettingConfig` | Column setting panel config type               |
| `createIndexColumn` | Factory for the index column (reused by the selected-rows popover)         |
| `PaginationConfig`  | Pagination config type                           |

## Changelog

### 1.2.0

- Added `fillHeight`: fills the container and pins the footer in auto-height mode; ignored when `height` is set.
- Fixed the empty-state placeholder border line.
- Removed antd internal class dependencies from `style.ts`.

See [CHANGELOG.md](./CHANGELOG.md) for details.

## Development

```bash
git clone https://github.com/29dev-code/antd-dataset-table.git
cd antd-dataset-table
npm install

npm run dev         # watch build
npm run build       # production build
npm run preview     # start preview
```

## License

MIT © 29dev
