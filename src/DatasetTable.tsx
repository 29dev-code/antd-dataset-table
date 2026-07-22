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
  TableRowSelection,
} from "antd/es/table/interface";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ColumnSetting from "./ColumnSetting";
import SelectedPopover from "./SelectedPopover";
import type { ColumnConfig } from "./types";
import { columnItemToConfig, createIndexColumn, type ColumnItem, type PaginationConfig, type SelectionConfig } from "./types";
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
    ...restProps
  } = props;
  const storageKey = name ? `table-column-${name}` : null;
  const [isSelectMode, setIsSelectMode] = useState(false);
  // antd 的 rowSelection.onChange 第二参(selectedRows)在分页时只包含当前页的记录。
  // 用 Map 累积所有跨页选中的 key→record 映射, 避免翻页后丢失已选数据。
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const selectedRecordMapRef = useRef(new Map<React.Key, RecordType>());
  const selectedRowItems = useMemo(
    () =>
      selectedRowKeys.map((key) => selectedRecordMapRef.current.get(key)).filter((item): item is RecordType => item != null),
    [selectedRowKeys]
  );
  const tableContainerRef = useRef<HTMLDivElement | null>(null);

  const tableHeight = useTableHeight(tableContainerRef, { size });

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
  // 避免 set-state-in-effect 警告。React 18+ 自动批处理, 只触发一次额外渲染。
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
      return { ...column, key: String(column.key), dataIndex: column.dataIndex };
    });
  }, [columns]);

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

  const rowSelection: TableRowSelection<RecordType> | undefined = useMemo(() => {
    if (!isSelectMode) return undefined;
    return {
      selectedRowKeys,
      preserveSelectedRowKeys: true,
      columnWidth: 32,
      onChange: (newKeys: React.Key[], newItems: RecordType[]) => {
        const newKeySet = new Set(newKeys);
        const previousKeySet = new Set(selectedRowKeys);
        for (const key of selectedRowKeys) {
          if (!newKeySet.has(key)) {
            selectedRecordMapRef.current.delete(key);
          }
        }
        for (const item of newItems) {
          const itemKey = item[rowKey] as React.Key;
          if (!previousKeySet.has(itemKey)) {
            selectedRecordMapRef.current.set(itemKey, item);
          }
        }
        setSelectedRowKeys(newKeys);
        selectionConfig?.onChange?.(Array.from(selectedRecordMapRef.current.values()));
      },
    };
  }, [isSelectMode, selectedRowKeys, rowKey, selectionConfig]);

  const handleSelectedItemsChange = useCallback(
    (newItems: RecordType[]) => {
      // 从 SelectedPopover 来的变更包含完整的记录列表, 重建 Map
      selectedRecordMapRef.current = new Map();
      const newKeys = newItems.map((item) => item[rowKey] as React.Key);
      newItems.forEach((item, index) => {
        selectedRecordMapRef.current.set(newKeys[index], item);
      });
      setSelectedRowKeys(newKeys);
    },
    [rowKey]
  );

  const scrollConfig = useMemo(
    () => ({
      x: "max-content",
      y: tableHeight > 0 ? (bordered ? tableHeight - 2 : tableHeight) : undefined,
    }),
    [tableHeight, bordered]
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
                  <Button
                    type="default"
                    icon={<StopOutlined />}
                    onClick={() => {
                      setIsSelectMode(false);
                      setSelectedRowKeys([]);
                      selectedRecordMapRef.current = new Map();
                    }}
                  >
                    关闭多选
                  </Button>
                  <SelectedPopover
                    rowKey={String(rowKey)}
                    dataColumns={columns}
                    displayColumnKeys={selectionConfig.displayColumnKeys}
                    dataSource={selectedRowItems}
                    onChange={handleSelectedItemsChange}
                  />
                </Space.Compact>
                {selectionConfig.batchActionRender?.(selectedRowItems)}
              </>
            ) : (
              <>
                <Button type="default" icon={<CheckSquareOutlined />} onClick={() => setIsSelectMode(true)}>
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
      selectedRowItems,
      rowKey,
      columnConfigs,
      selectionConfig,
      columns,
      paginationConfig,
      extraActionRender,
      handleColumnConfigChange,
      handleResetColumnConfig,
      handleSelectedItemsChange,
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
