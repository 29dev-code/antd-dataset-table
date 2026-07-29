import type { ColumnType } from "antd/es/table";

// 扩展 antd ColumnType, 覆盖 key/title/dataIndex/render 类型
export interface ColumnItem<RecordType> extends Omit<ColumnType<RecordType>, "key" | "title" | "dataIndex" | "render"> {
  key: string;
  title?: string;
  dataIndex?: string | string[];
  /** 自定义渲染函数, 参数为当前行数据和当前页内索引 */
  render?: ({ record, index }: { record: RecordType; index: number }) => React.ReactNode;
}

// ColumnSetting 用的列配置状态
export interface ColumnConfig {
  key: string;
  title: string;
  visible: boolean;
}

// ColumnItem → ColumnConfig 转换函数
export function columnItemToConfig<RecordType>(column: ColumnItem<RecordType>): ColumnConfig {
  return {
    key: String(column.key),
    title: String(column.title ?? ""),
    visible: !column.hidden,
  };
}

export interface SelectionConfig<RecordType> {
  /** 勾选行后, 需要额外展示在弹出框中的列 key 列表(如 ID, 名称等标识字段) */
  displayColumnKeys: string[];
  /** 批量操作区域的渲染函数, records 为当前已勾选的记录列表 */
  batchActionRender?: (records: RecordType[]) => React.ReactNode;
  /** 勾选状态变化时的回调, records 为当前已勾选的记录列表 */
  onChange?: (records: RecordType[]) => void;
  /** 选中行 key 列表, 始终受控: 由外部传入, 勾选变化通过 onChange 通知父组件更新 */
  selectedRowKeys: React.Key[];
  /** 是否强制开启多选模式, 为 true 时多选不可关闭, 默认 false */
  forcedSelectMode?: boolean;
}

export interface PaginationConfig {
  page?: number | string;
  pageSize?: number | string;
  totalCount: number;
  /** 分页变化回调, page 为页码(从 1 开始), pageSize 为每页条数 */
  onChange?: (page: number, pageSize: number) => void;
  pageSizeOptions?: number[];
}

// DatasetTable 和 SelectedPopover 共用序号列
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
