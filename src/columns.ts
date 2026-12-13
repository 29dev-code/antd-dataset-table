import type { ColumnsType, ColumnType } from "antd/es/table";
import type { ColumnAlign, ColumnConfig, ColumnItem } from "./types";
import { DEFAULT_COLUMN_WIDTH, resolveColumnWidth } from "./types";

/** 填充列 key: 列宽总和不足容器宽度时补一列, 让表格宽度精确等于容器宽度 */
export const FILLER_COLUMN_KEY = "__dataset_table_filler__";

export const INDEX_COLUMN_WIDTH = 60;
/** 操作列兜底宽度: 测量前先按它渲染, 也用于显式固定宽度 */
export const ACTION_COLUMN_WIDTH = 160;
/** 操作列自适应宽度的收放边界, 防止异常内容把表格撑坏 */
export const ACTION_COLUMN_MIN_WIDTH = 72;
export const ACTION_COLUMN_MAX_WIDTH = 480;
/** antd 会给 expandable 自动补一列展开列, 它不在 columns 里但占实际宽度 */
export const EXPAND_COLUMN_WIDTH = 40;

export interface ResizeHandlers {
  onResizeStart: (event: React.PointerEvent<HTMLElement>, columnKey: string) => void;
  onResizeReset: (event: React.MouseEvent<HTMLElement>, columnKey: string) => void;
}

export interface CellAlignOptions {
  headerAlign?: ColumnAlign;
  bodyAlign?: ColumnAlign;
}

/**
 * 表头 / 表体对齐落成单元格 style.textAlign.
 * rc-table 的合并顺序是 `alignStyle → onHeaderCell/onCell 的 style`, 所以单元格级样式能盖住 align;
 * 同时把 align 删掉, 避免与分开设置的两种对齐冲突(老代码运行时传进来的 align 也会被忽略).
 */
export function withCellAlign<RecordType>(column: ColumnType<RecordType>, options: CellAlignOptions): ColumnType<RecordType> {
  const next: ColumnType<RecordType> = { ...column };
  const { headerAlign, bodyAlign } = options;
  delete next.align;

  if (headerAlign) {
    const userOnHeaderCell = column.onHeaderCell;
    next.onHeaderCell = (info) => {
      const userProps = userOnHeaderCell?.(info) ?? {};
      return { ...userProps, style: { ...userProps.style, textAlign: headerAlign } };
    };
  }

  if (bodyAlign) {
    const userOnCell = column.onCell;
    next.onCell = (record, rowIndex) => {
      const userProps = userOnCell?.(record, rowIndex) ?? {};
      return { ...userProps, style: { ...userProps.style, textAlign: bodyAlign } };
    };
  }

  return next;
}

/**
 * ColumnItem.render 的签名是 `{ record, index }`, 与 antd 的 `(value, record, index)` 不同,
 * 这里做一层适配. 只在 columns 变化时调用, 渲染期不产生新函数.
 * headerAlign / bodyAlign 是本组件的对齐字段, 由 withCellAlign 转成单元格样式, 不进 antd 列对象.
 */
export function toAntdColumns<RecordType>(columns: ColumnItem<RecordType>[]): ColumnsType<RecordType> {
  return columns.map((column) => {
    const { headerAlign, bodyAlign, render, ...rest } = column;
    const next = withCellAlign<RecordType>(rest as ColumnType<RecordType>, { headerAlign, bodyAlign });

    if (render) {
      const columnRender = render;
      next.render = (_value: unknown, record: RecordType, index: number) => columnRender({ record, index });
    }

    return next;
  });
}

/**
 * 按列配置把用户列铺成 antd 列:
 * 顺序取配置顺序(配置已按固定区稳定分区), 过滤隐藏列, 注入宽度 / 固定状态 / 拖动条.
 */
export function applyColumnConfig<RecordType>(
  dataColumns: ColumnsType<RecordType>,
  configs: ColumnConfig[],
  options: { resizeEnabled: boolean } & ResizeHandlers
): ColumnsType<RecordType> {
  const { resizeEnabled, onResizeStart, onResizeReset } = options;
  const columnMap = new Map(dataColumns.map((column) => [String(column.key), column]));

  const result: ColumnsType<RecordType> = [];
  for (const config of configs) {
    if (!config.visible) continue;
    const column = columnMap.get(config.key);
    if (!column) continue;

    const declaredWidth = typeof column.width === "number" ? column.width : undefined;
    // 开启拖动时必须每列都有数值宽度: fixed 布局下没有宽度的列会均分剩余空间, 不可控
    const width = resizeEnabled ? resolveColumnWidth(config, declaredWidth) : (config.width ?? declaredWidth);

    const next: ColumnType<RecordType> = { ...column, width, fixed: config.fixed };

    if (resizeEnabled) {
      const userHeaderCell = column.onHeaderCell;
      next.onHeaderCell = (columnInfo) => {
        const userProps = userHeaderCell?.(columnInfo) ?? {};
        return {
          ...userProps,
          resizeKey: config.key,
          resizable: true,
          onResizeStart,
          onResizeReset,
        } as unknown as React.ThHTMLAttributes<HTMLTableCellElement>;
      };
    }

    result.push(next);
  }

  return result;
}

/** 列宽总和; 没有数值宽度的列按兜底宽度计算 */
export function sumColumnWidths<RecordType>(columns: ColumnsType<RecordType>, extraWidth = 0): number {
  return columns.reduce(
    (sum, column) => sum + (typeof column.width === "number" ? column.width : DEFAULT_COLUMN_WIDTH),
    extraWidth
  );
}

/**
 * 内容宽度不足容器时补一列不可见的填充列.
 * 必须插在右固定列之前, 否则右固定列不再位于数组末尾, antd 的 sticky 会错位.
 */
export function insertFillerColumn<RecordType>(
  columns: ColumnsType<RecordType>,
  fillerWidth: number
): ColumnsType<RecordType> {
  if (fillerWidth <= 1) return columns;

  const filler: ColumnType<RecordType> = {
    key: FILLER_COLUMN_KEY,
    title: "",
    dataIndex: FILLER_COLUMN_KEY,
    width: fillerWidth,
    className: "dtable-filler-cell",
    render: () => null,
  };

  const next = [...columns];
  const insertAt = next.findIndex((column) => column.fixed === "right");
  next.splice(insertAt < 0 ? next.length : insertAt, 0, filler);
  return next;
}
