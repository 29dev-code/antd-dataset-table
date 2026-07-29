import { CheckSquareOutlined, StopOutlined } from "@ant-design/icons";
import { Button, ConfigProvider, Flex, Pagination, Space, Table } from "antd";
import type { TableProps } from "antd/es/table";
import type {
  ColumnsType,
  ColumnType,
  FilterValue,
  SorterResult,
  TableCurrentDataSource,
  TablePaginationConfig,
} from "antd/es/table/interface";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ColumnSetting from "./ColumnSetting";
import SelectedPopover from "./SelectedPopover";
import type { ColumnConfig } from "./types";
import { columnItemToConfig, createIndexColumn, type ColumnItem, type PaginationConfig, type SelectionConfig } from "./types";
import { useSelection } from "./useSelection";
import { useTableHeight } from "./useTableHeight";

interface DatasetTableProps<RecordType> extends Omit<
  TableProps<RecordType>,
  "rowKey" | "columns" | "rowSelection" | "pagination" | "sticky" | "showSorterTooltip" | "scroll"
> {
  name?: string;
  rowKey?: keyof RecordType;
  columns: ColumnItem<RecordType>[];
  selectionConfig?: SelectionConfig<RecordType>;
  rowActionRender?: (record: RecordType) => React.ReactNode;
  paginationConfig?: PaginationConfig;
  extraActionRender?: () => React.ReactNode;
  onSortChange?: (sortKey?: string) => void;
  /** 固定表格滚动区高度(scroll.y); 不传时按容器实际高度自动计算 */
  height?: number;
}

// Footer 右侧(分页 + 列设置): 与左侧选择区域通过 memo 隔离, 选中项变化时不重渲染
interface FooterRightProps {
  paginationConfig?: PaginationConfig;
  columnConfigs: ColumnConfig[];
  onColumnConfigChange: (configs: ColumnConfig[]) => void;
  onResetColumnConfig: () => void;
}

const FooterRight = memo(function FooterRight({
  paginationConfig,
  columnConfigs,
  onColumnConfigChange,
  onResetColumnConfig,
}: FooterRightProps) {
  return (
    <Flex flex="50%" gap={8} justify="flex-end">
      {paginationConfig && (
        <Pagination
          current={Number(paginationConfig.page ?? 1)}
          pageSize={Number(paginationConfig.pageSize ?? 15)}
          total={paginationConfig.totalCount}
          showSizeChanger={true}
          pageSizeOptions={
            paginationConfig.pageSizeOptions?.length ? paginationConfig.pageSizeOptions : [10, 15, 20, 30, 50, 100]
          }
          onChange={paginationConfig.onChange}
        />
      )}
      <ColumnSetting columnConfigs={columnConfigs} onChange={onColumnConfigChange} onReset={onResetColumnConfig} />
    </Flex>
  );
});

// 泛型约束: RecordType 必须是对象类型, 排除 null/undefined 等, 保证 rowKey 与 record 存取合法
function DatasetTableInner<RecordType extends Record<keyof RecordType, unknown>>(props: DatasetTableProps<RecordType>) {
  const {
    name,
    // 默认 id, 调用方需保证 id 是 RecordType 的有效 key
    rowKey = "id" as keyof RecordType,
    columns,
    dataSource,
    selectionConfig,
    expandable,
    rowActionRender,
    paginationConfig,
    extraActionRender,
    onSortChange,
    size = "middle",
    bordered,
    height,
    ...restProps
  } = props;
  const storageKey = name ? `table-column-${name}` : null;
  const { isSelectMode, handleOpenSelectMode, handleCloseSelectMode, selectedRows, handleSelectedRowsChange, rowSelection } =
    useSelection({ selectionConfig, dataSource, rowKey });
  const tableContainerRef = useRef<HTMLDivElement | null>(null);

  const availableHeight = useTableHeight(tableContainerRef, { size });

  // 从 localStorage 恢复列配置, 只保留仍存在 columns 中的配置项
  const [columnConfigs, setColumnConfigs] = useState<ColumnConfig[]>(() => {
    const defaultConfigs = columns.map(columnItemToConfig);

    if (!storageKey) return defaultConfigs;

    if (typeof window === "undefined") return defaultConfigs;

    try {
      const stored = localStorage.getItem(storageKey);
      if (!stored) return defaultConfigs;

      const parsed: ColumnConfig[] = JSON.parse(stored);
      const keySet = new Set(columns.map((column) => String(column.key)));
      const valid = parsed.filter((column) => keySet.has(column.key));

      return valid.length > 0 ? valid : defaultConfigs;
    } catch {
      return defaultConfigs;
    }
  });

  // 同步 columns prop 变化(新增/移除列): 用 render 时 setState 替代 useEffect,
  // 避免 set-state-in-effect 警告. React 18+ 自动批处理, 只触发一次额外渲染.
  const columnKeys = useMemo(() => columns.map((column) => String(column.key)).join(","), [columns]);
  const [previousColumnKeys, setPreviousColumnKeys] = useState(columnKeys);
  if (columnKeys !== previousColumnKeys) {
    setPreviousColumnKeys(columnKeys);
    setColumnConfigs((previous) => {
      const existingMap = new Map(previous.map((columnConfig) => [columnConfig.key, columnConfig]));
      return columns.map((column) => {
        const key = String(column.key);
        const existing = existingMap.get(key);
        return existing ?? columnItemToConfig(column);
      });
    });
  }

  useEffect(() => {
    if (storageKey && typeof window !== "undefined") {
      try {
        localStorage.setItem(storageKey, JSON.stringify(columnConfigs));
      } catch {
        // 静默失败, 避免存储满或禁用时崩溃
      }
    }
  }, [columnConfigs, storageKey]);

  const handleResetColumnConfig = useCallback(() => {
    const defaultColumnConfigs = columns.map(columnItemToConfig);
    setColumnConfigs(defaultColumnConfigs);
  }, [columns]);

  const handleColumnConfigChange = useCallback((newConfigs: ColumnConfig[]) => {
    setColumnConfigs(newConfigs);
  }, []);

  const indexColumn = useMemo(() => createIndexColumn<RecordType>(), []);

  const actionColumn = useMemo<ColumnType<RecordType> | null>(() => {
    if (!rowActionRender) return null;
    return {
      key: "action",
      title: "操作",
      dataIndex: "action",
      width: 160,
      align: "center",
      fixed: "right",
      render: (_value, record) => rowActionRender(record),
    };
  }, [rowActionRender]);

  // 适配 ColumnItem.render({record, index}) 与 antd (value, record, index) 的签名差异,
  // 仅在 columns 变化时重建, 渲染期不产生新函数
  const dataColumns = useMemo<ColumnsType<RecordType>>(() => {
    return columns.map((column) => {
      if (column.render) {
        const columnRender = column.render;
        return {
          ...column,
          render: (value: unknown, record: RecordType, index: number) => columnRender({ record, index }),
        };
      }
      return { ...column };
    });
  }, [columns]);

  // 列管线最终组装: 按列配置的顺序与显隐过滤可见列, 前后拼接序号列与操作列
  const tableColumns = useMemo<ColumnsType<RecordType>>(() => {
    const columnMap = new Map(dataColumns.map((col) => [String(col.key), col]));

    const orderedColumns = columnConfigs
      .filter((config) => config.visible)
      .map((config) => columnMap.get(config.key))
      .filter((column): column is ColumnType<RecordType> => column != null);

    const allColumns: ColumnsType<RecordType> = [indexColumn, ...orderedColumns];
    if (actionColumn) allColumns.push(actionColumn);

    return allColumns;
  }, [dataColumns, columnConfigs, indexColumn, actionColumn]);

  // scroll.y: 传入 height 时固定使用该高度, 否则按容器实际高度自动计算;
  // 容器未就绪(高度 0)时退化为 undefined 避免塌陷; bordered 时上下边框各 1px, 减 2 防滚动条
  const scrollHeight = height ?? availableHeight;
  const scrollConfig = useMemo(
    () => ({
      x: "max-content",
      y: scrollHeight > 0 ? (bordered ? scrollHeight - 2 : scrollHeight) : undefined,
    }),
    [scrollHeight, bordered]
  );

  // 展开行配置: columnWidth=40 给展开按钮列保留足够空间, 避免 antd 版本升级后按钮被压缩
  const expandableConfig = useMemo(() => {
    if (expandable) return { ...expandable, columnWidth: 40 };
    return { columnWidth: 40 };
  }, [expandable]);

  const footerRender = useCallback(
    () => (
      <Flex justify="space-between" align="center" style={{ width: "100%" }}>
        <Flex flex="50%" gap={8} justify="flex-start">
          {selectionConfig ? (
            isSelectMode ? (
              <>
                <Space.Compact>
                  {/* 强制多选模式下不渲染关闭按钮, 多选不可关闭 */}
                  {!selectionConfig.forcedSelectMode && (
                    <Button type="default" icon={<StopOutlined />} onClick={handleCloseSelectMode}>
                      关闭多选
                    </Button>
                  )}
                  <SelectedPopover
                    rowKey={String(rowKey)}
                    dataColumns={columns}
                    displayColumnKeys={selectionConfig.displayColumnKeys}
                    dataSource={selectedRows}
                    onChange={handleSelectedRowsChange}
                  />
                </Space.Compact>
                {selectionConfig.batchActionRender?.(selectedRows)}
              </>
            ) : (
              <>
                <Button type="default" icon={<CheckSquareOutlined />} onClick={handleOpenSelectMode}>
                  开启多选
                </Button>
                {extraActionRender?.()}
              </>
            )
          ) : (
            extraActionRender?.()
          )}
        </Flex>

        <FooterRight
          paginationConfig={paginationConfig}
          columnConfigs={columnConfigs}
          onColumnConfigChange={handleColumnConfigChange}
          onResetColumnConfig={handleResetColumnConfig}
        />
      </Flex>
    ),
    [
      isSelectMode,
      handleOpenSelectMode,
      handleCloseSelectMode,
      selectedRows,
      rowKey,
      columnConfigs,
      selectionConfig,
      columns,
      paginationConfig,
      extraActionRender,
      handleColumnConfigChange,
      handleResetColumnConfig,
      handleSelectedRowsChange,
    ]
  );

  // sortKey 格式: "field" 升序, "-field" 降序, undefined 取消排序
  const handleTableChange = useCallback(
    (
      _pagination: TablePaginationConfig,
      _filters: Record<string, FilterValue | null>,
      sorter: SorterResult<RecordType> | SorterResult<RecordType>[],
      extra: TableCurrentDataSource<RecordType>
    ) => {
      if (extra.action === "sort") {
        // antd 的 sorter 可能是单个对象或数组, 统一取第一个
        const [firstSorter = {}] = Array.isArray(sorter) ? sorter : [sorter];
        if (firstSorter.order === "ascend") {
          onSortChange?.(`${firstSorter.field}`);
        } else if (firstSorter.order === "descend") {
          onSortChange?.(`-${firstSorter.field}`);
        } else {
          onSortChange?.(undefined);
        }
      }
    },
    [onSortChange]
  );

  // Pagination 主题配置, 缓存引用避免每次 render 新建触发 ConfigProvider 重算
  const paginationTheme = useMemo(() => ({ components: { Pagination: { itemBg: "transparent" } } }), []);

  return (
    <ConfigProvider theme={paginationTheme}>
      <div ref={tableContainerRef} style={{ width: "100%", height: "100%", minHeight: 0 }}>
        <Table<RecordType>
          {...restProps}
          size={size}
          bordered={bordered}
          rowKey={rowKey}
          columns={tableColumns}
          dataSource={dataSource}
          showSorterTooltip={false}
          rowSelection={rowSelection}
          pagination={false}
          scroll={scrollConfig}
          expandable={expandableConfig}
          footer={footerRender}
          onChange={handleTableChange}
        />
      </div>
    </ConfigProvider>
  );
}

// memo 包裹后类型信息会丢失, 用 as 断言保留泛型签名, 确保外部能传入 RecordType
const DatasetTable = memo(DatasetTableInner) as typeof DatasetTableInner;

export type { ColumnItem, DatasetTableProps, PaginationConfig, SelectionConfig };
export default DatasetTable;
