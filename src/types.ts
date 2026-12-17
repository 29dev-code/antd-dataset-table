import type { ColumnType } from "antd/es/table";

/** 单元格对齐方向, 与 antd ColumnType.align 的取值范围一致 */
export type ColumnAlign = "left" | "center" | "right";

// 扩展 antd ColumnType, 覆盖 key/title/dataIndex/render/align 类型
// align 会同时作用于表头和表体, 这里拆成 headerAlign / bodyAlign 两个独立字段
export interface ColumnItem<RecordType>
  extends Omit<ColumnType<RecordType>, "key" | "title" | "dataIndex" | "render" | "align"> {
  key: string;
  title?: string;
  dataIndex?: string | string[];
  /** 表头对齐, 默认靠左 */
  headerAlign?: ColumnAlign;
  /** 表体对齐, 默认靠左 */
  bodyAlign?: ColumnAlign;
  /** 自定义渲染函数, 参数为当前行数据和当前页内索引 */
  render?: ({ record, index }: { record: RecordType; index: number }) => React.ReactNode;
}

/** 列固定状态, 不固定用 undefined 表示 */
export type ColumnFixedType = "left" | "right";

// ColumnSetting 用的列配置状态
export interface ColumnConfig {
  key: string;
  title: string;
  visible: boolean;
  /** 列宽(px); 未设置时按 DEFAULT_COLUMN_WIDTH 兜底 */
  width?: number;
  /** 固定状态; undefined = 不固定 */
  fixed?: ColumnFixedType;
}

// fixed 布局下没有显式宽度的列会均分剩余空间, 行为不可控, 统一兜底
export const DEFAULT_COLUMN_WIDTH = 120;
export const MIN_COLUMN_WIDTH = 80;
export const MAX_COLUMN_WIDTH = 800;

/** 把任意宽度收敛到合法区间, 非数字返回兜底值 */
export function clampColumnWidth(width: number | undefined, minWidth: number, maxWidth: number): number {
  const value = typeof width === "number" && Number.isFinite(width) ? width : DEFAULT_COLUMN_WIDTH;
  if (value < minWidth) return minWidth;
  if (value > maxWidth) return maxWidth;
  return Math.round(value);
}

/** 取列的渲染宽度: 配置宽度 > 列定义宽度 > 兜底 */
export function resolveColumnWidth(config: ColumnConfig, fallbackWidth?: number): number {
  if (typeof config.width === "number") return config.width;
  if (typeof fallbackWidth === "number") return fallbackWidth;
  return DEFAULT_COLUMN_WIDTH;
}

function normalizeFixed(fixed: ColumnType<unknown>["fixed"]): ColumnFixedType | undefined {
  // antd 的 FixedType 额外支持 boolean 与 'start' / 'end', 统一收敛到 left / right
  if (fixed === "left" || fixed === "start") return "left";
  if (fixed === "right" || fixed === "end") return "right";
  if (fixed === true) return "left";
  return undefined;
}

// ColumnItem → ColumnConfig 转换函数
export function columnItemToConfig<RecordType>(column: ColumnItem<RecordType>): ColumnConfig {
  return {
    key: String(column.key),
    title: String(column.title ?? ""),
    visible: !column.hidden,
    width: typeof column.width === "number" ? column.width : undefined,
    fixed: normalizeFixed(column.fixed),
  };
}

/**
 * 稳定分区: 左固定 → 不固定 → 右固定, 同区内保持原有相对顺序.
 * antd 要求固定列在数组两端连续, 因此配置数组的物理顺序必须等于渲染顺序,
 * 三区面板只是这个数组的视图, 不存第二份真相.
 */
export function normalizeColumnConfigs(configs: ColumnConfig[]): ColumnConfig[] {
  const left: ColumnConfig[] = [];
  const normal: ColumnConfig[] = [];
  const right: ColumnConfig[] = [];
  for (const config of configs) {
    if (config.fixed === "left") left.push(config);
    else if (config.fixed === "right") right.push(config);
    else normal.push(config);
  }
  return [...left, ...normal, ...right];
}

export interface SelectionConfig<RecordType> {
  /** 勾选行后, 需要额外展示在弹出框中的列 key 列表(如 ID, 名称等标识字段) */
  displayColumnKeys: string[];
  /** 批量操作区域的渲染函数, records 为当前已勾选的记录列表 */
  batchActionRender?: (records: RecordType[]) => React.ReactNode;
  /**
   * 勾选状态变化回调. keys 是唯一真相(含跨页未加载的记录), records 为可解析到的记录,
   * 二者长度可能不同, 需要持久化时请以 keys 为准.
   */
  onChange?: (records: RecordType[], keys: React.Key[]) => void;
  /** 选中行 key 列表, 始终受控: 由外部传入, 勾选变化通过 onChange 通知父组件更新 */
  selectedRowKeys: React.Key[];
  /** 是否强制开启多选模式, 为 true 时多选不可关闭, 默认 false */
  forcedSelectMode?: boolean;
  /** 多选模式下点击整行切换勾选状态, 默认 true; 传 false 关闭. 普通浏览时不会触发 */
  rowClickSelect?: boolean;
  /** 追加到默认忽略列表的 CSS 选择器, 命中的元素点击不触发行勾选 */
  ignoreRowClickSelector?: string;
}

export interface ResizeConfig {
  /** 最小列宽, 默认 80 */
  minWidth?: number;
  /** 最大列宽, 默认 800 */
  maxWidth?: number;
  /** 按列覆盖最小宽度, 返回 undefined 时用全局 minWidth */
  getColumnMinWidth?: (key: string) => number | undefined;
  /** 列宽提交回调(拖动结束 / 双击复位 / 重置), 便于外部同步到服务端 */
  onResizeEnd?: (widths: Record<string, number>) => void;
}

/** 列设置面板配置 */
export interface ColumnSettingConfig {
  /** 三个固定区域的自定义名称 */
  zoneLabels?: { left?: string; normal?: string; right?: string };
  /** 是否允许调整固定状态(关闭后面板退化为单列排序列表), 默认 true */
  allowFixed?: boolean;
}

export interface PaginationConfig {
  page?: number | string;
  pageSize?: number | string;
  totalCount: number;
  /** 分页变化回调, page 为页码(从 1 开始), pageSize 为每页条数 */
  onChange?: (page: number, pageSize: number) => void;
  pageSizeOptions?: number[];
}

// 已选弹窗用的序号列(DatasetTable 的序号列在多选模式下还要内嵌复选框, 单独实现)
export function createIndexColumn<RecordType>(): ColumnType<RecordType> {
  return {
    title: "序号",
    dataIndex: "index",
    width: 60,
    align: "center",
    fixed: "left",
    render: (_value: unknown, _record: RecordType, index: number) => index + 1,
  };
}
