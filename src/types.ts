import type { ColumnType } from "antd/es/table";

// 扩展 antd ColumnType, 覆盖 key/title/dataIndex/render 类型
export interface ColumnItem<RecordType> extends Omit<ColumnType<RecordType>, "key" | "title" | "dataIndex" | "render"> {
  key: string;
  title?: string;
  dataIndex?: string | string[];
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
  displayColumnKeys: string[];
  batchActionRender?: (records: RecordType[]) => React.ReactNode;
  onChange?: (records: RecordType[]) => void;
}

export interface PaginationConfig {
  page?: number | string;
  pageSize?: number | string;
  totalCount: number;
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
