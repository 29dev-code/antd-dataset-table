import { CheckSquareOutlined, StopOutlined } from "@ant-design/icons";
import { Button, Checkbox, ConfigProvider, Flex, Pagination, Space, Table } from "antd";
import type { TableProps } from "antd/es/table";
import type {
  ColumnsType,
  ColumnType,
  FilterValue,
  SorterResult,
  TableCurrentDataSource,
  TablePaginationConfig,
} from "antd/es/table/interface";
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import ColumnSetting from "./ColumnSetting";
import ResizableHeaderCell from "./ResizableHeaderCell";
import SelectedPopover from "./SelectedPopover";
import { shouldIgnoreRowClick } from "./rowClick";
import { ensureTableStyles } from "./style";
import type {
  ColumnConfig,
  ColumnItem,
  ColumnSettingConfig,
  PaginationConfig,
  ResizeConfig,
  SelectionConfig,
} from "./types";
import {
  DEFAULT_COLUMN_WIDTH,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  resolveColumnWidth,
} from "./types";
import { useColumnConfig } from "./useColumnConfig";
import { useColumnResize } from "./useColumnResize";
import { useSelection } from "./useSelection";
import { useTableHeight, useTableWidth } from "./useTableHeight";

// 填充列 key: 列宽总和不足容器宽度时补一列, 让表格宽度精确等于容器宽度.
// 否则浏览器会把多余空间摊给各列, 实际列宽与配置不一致, 固定列的 sticky 偏移就会错位.
const FILLER_COLUMN_KEY = "__dataset_table_filler__";

interface DatasetTableProps<RecordType> extends Omit<
  TableProps<RecordType>,
  "rowKey" | "columns" | "rowSelection" | "pagination" | "sticky" | "showSorterTooltip" | "scroll" | "tableLayout"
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
  /** 列宽拖动; 开启后表格切换为 fixed 布局(必须, 否则列宽只当 min-width 用) */
  resizable?: boolean | ResizeConfig;
  /** 列设置面板配置 */
  columnSettingConfig?: ColumnSettingConfig;
}

// Footer 右侧(分页 + 列设置): 与左侧选择区域通过 memo 隔离, 选中项变化时不重渲染
interface FooterRightProps {
  paginationConfig?: PaginationConfig;
  columnConfigs: ColumnConfig[];
  onColumnConfigChange: (configs: ColumnConfig[]) => void;
  onResetColumnConfig: () => void;
  columnSettingConfig?: ColumnSettingConfig;
}

const FooterRight = memo(function FooterRight({
  paginationConfig,
  columnConfigs,
  onColumnConfigChange,
  onResetColumnConfig,
  columnSettingConfig,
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
      <ColumnSetting
        columnConfigs={columnConfigs}
        onChange={onColumnConfigChange}
        onReset={onResetColumnConfig}
        settingConfig={columnSettingConfig}
      />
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
    resizable,
    columnSettingConfig,
    components,
    onRow,
    ...restProps
  } = props;

  const resizeEnabled = Boolean(resizable);
  const resizeOptions = typeof resizable === "object" ? resizable : undefined;
  const minColumnWidth = resizeOptions?.minWidth ?? MIN_COLUMN_WIDTH;
  const maxColumnWidth = resizeOptions?.maxWidth ?? MAX_COLUMN_WIDTH;

  // 悬停/拖动态样式只注入一次
  useLayoutEffect(() => {
    ensureTableStyles();
  }, []);

  const storageKey = name ? `table-column-${name}` : null;
  const {
    configs: columnConfigs,
    widthMap,
    commitWidth,
    resetWidth: resetColumnWidthByKey,
    moveColumn,
    reset: resetColumnConfig,
  } = useColumnConfig({ storageKey, columns });

  const {
    isSelectMode,
    handleOpenSelectMode,
    handleCloseSelectMode,
    selectedRows,
    selectedCount,
    toggleRow,
    handleSelectedRowsChange,
    selectedKeySet,
    allPageSelected,
    somePageSelected,
    toggleAllPage,
  } = useSelection({ selectionConfig, dataSource, rowKey });

  const tableContainerRef = useRef<HTMLDivElement | null>(null);
  const availableHeight = useTableHeight(tableContainerRef, { size });
  // 表头是否固定会决定 antd 用哪个节点做滚动容器, 变化时重新测量宽度
  const containerWidth = useTableWidth(tableContainerRef, `${availableHeight}-${height ?? ""}-${isSelectMode}`);

  const resizeOptionsRef = useRef(resizeOptions);
  resizeOptionsRef.current = resizeOptions;

  const { startResize, resetColumnWidth } = useColumnResize({
    containerRef: tableContainerRef,
    enabled: resizeEnabled,
    minWidth: minColumnWidth,
    maxWidth: maxColumnWidth,
    getColumnMinWidth: resizeOptions?.getColumnMinWidth,
    onCommit: commitWidth,
    onReset: resetColumnWidthByKey,
  });

  // 列宽变化后通知外部(拖动结束 / 双击复位 / 重置), 首帧跳过
  const widthSignature = useMemo(
    () => columnConfigs.map((config) => `${config.key}:${config.width ?? ""}`).join("|"),
    [columnConfigs]
  );
  const widthMapRef = useRef(widthMap);
  widthMapRef.current = widthMap;
  const isFirstWidthEffect = useRef(true);
  useEffect(() => {
    if (isFirstWidthEffect.current) {
      isFirstWidthEffect.current = false;
      return;
    }
    resizeOptionsRef.current?.onResizeEnd?.(widthMapRef.current);
  }, [widthSignature]);

  const handleResetColumnConfig = useCallback(() => {
    resetColumnConfig();
  }, [resetColumnConfig]);

  // 复选框并进序号列(不单独占一列), 所以关闭多选时列宽列数都不变, 切换不会推走表格.
  // 例外: forcedSelectMode 下多选常开、不会来回切, 才能安全地多给一列专门放复选框.
  const dedicatedSelectColumn = Boolean(selectionConfig?.forcedSelectMode);
  const inlineCheckbox = isSelectMode && !dedicatedSelectColumn;

  const renderRowCheckbox = useCallback(
    (record: RecordType, rowIndex: number) => (
      <Checkbox
        checked={selectedKeySet.has(record[rowKey] as React.Key)}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => toggleRow(record, { shiftKey: (event.nativeEvent as MouseEvent).shiftKey })}
        aria-label={`选择第 ${rowIndex + 1} 行`}
      />
    ),
    [selectedKeySet, toggleRow, rowKey]
  );

  const headerCheckbox = useMemo(
    () => (
      <Checkbox
        checked={allPageSelected}
        indeterminate={somePageSelected}
        onChange={toggleAllPage}
        aria-label="全选当前页"
      />
    ),
    [allPageSelected, somePageSelected, toggleAllPage]
  );

  const indexColumn = useMemo<ColumnType<RecordType>>(() => {
    // 序号与复选框共用一格, 靠 CSS 交叉淡入淡出切换, 两者都居中对齐不会跳动
    const cell = (content: React.ReactNode, checkbox: React.ReactNode) => (
      <span className="dts-index-cell" data-select={inlineCheckbox}>
        <span className="dts-index-num">{content}</span>
        <span className="dts-index-check">{checkbox}</span>
      </span>
    );

    return {
      key: "__index__",
      title: cell("序号", headerCheckbox),
      dataIndex: "index",
      width: 60,
      align: "center",
      fixed: "left",
      render: (_value: unknown, record: RecordType, rowIndex: number) => cell(rowIndex + 1, renderRowCheckbox(record, rowIndex)),
    };
  }, [inlineCheckbox, headerCheckbox, renderRowCheckbox]);

  // 强制多选模式: 多给一列专门放复选框, 序号列回归纯数字
  const selectColumn = useMemo<ColumnType<RecordType> | null>(() => {
    if (!dedicatedSelectColumn) return null;
    return {
      key: "__select__",
      title: headerCheckbox,
      width: 32,
      align: "center",
      fixed: "left",
      className: "dts-select-cell",
      render: (_value: unknown, record: RecordType, rowIndex: number) => renderRowCheckbox(record, rowIndex),
    };
  }, [dedicatedSelectColumn, headerCheckbox, renderRowCheckbox]);

  const actionColumn = useMemo<ColumnType<RecordType> | null>(() => {
    if (!rowActionRender) return null;
    return {
      key: "action",
      title: "操作",
      dataIndex: "action",
      width: 160,
      align: "center",
      fixed: "right",
      // 操作列整列不参与"点行勾选", 避免误触
      onCell: () => ({ "data-row-select-ignore": true }) as React.HTMLAttributes<HTMLTableCellElement>,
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

  // 用户列: 按配置顺序取(配置已按固定区稳定分区), 注入宽度 / 固定 / 拖动条
  const builtColumns = useMemo<ColumnsType<RecordType>>(() => {
    const columnMap = new Map(dataColumns.map((column) => [String(column.key), column]));
    const list: ColumnsType<RecordType> = [];

    for (const config of columnConfigs) {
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
            onResizeStart: startResize,
            onResizeReset: resetColumnWidth,
          } as unknown as React.ThHTMLAttributes<HTMLTableCellElement>;
        };
      }

      list.push(next);
    }

    return list;
  }, [dataColumns, columnConfigs, resizeEnabled, startResize, resetColumnWidth]);

  // 列管线最终组装: [选择列][展开列] + 序号列 + 用户列 + (填充列) + 操作列
  const assembledColumns = useMemo<ColumnsType<RecordType>>(() => {
    const allColumns: ColumnsType<RecordType> = [];
    if (selectColumn) allColumns.push(selectColumn);
    allColumns.push(indexColumn, ...builtColumns);
    if (actionColumn) allColumns.push(actionColumn);
    return allColumns;
  }, [selectColumn, indexColumn, builtColumns, actionColumn]);

  // antd 内部还会自动补选择列(32)与展开列(40): 它们不在 columns 里但占实际宽度.
  // 展开列只在提供了 expandedRowRender 时才插入(见 @rc-component/table Table.js:153),
  // 算错这 40px 会让浏览器把差额摊给所有列, 固定列的 sticky 偏移随之整体错位.
  const hasExpandColumn = Boolean(expandable?.expandedRowRender);
  // 复选框已在序号列内, 不再额外占列; 只有 antd 自动插入的展开列需要计入
  const prefixWidth = hasExpandColumn ? 40 : 0;

  // 内容宽度(不含填充列), 用于 fixed 布局下的 scroll.x 计算
  const contentWidth = useMemo(
    () =>
      assembledColumns.reduce(
        (sum, column) => sum + (typeof column.width === "number" ? column.width : DEFAULT_COLUMN_WIDTH),
        prefixWidth
      ),
    [assembledColumns, prefixWidth]
  );

  const tableColumns = useMemo<ColumnsType<RecordType>>(() => {
    if (!resizeEnabled) return assembledColumns;

    const fillerWidth = containerWidth - contentWidth;
    if (fillerWidth <= 1) return assembledColumns;

    const filler: ColumnType<RecordType> = {
      key: FILLER_COLUMN_KEY,
      title: "",
      dataIndex: FILLER_COLUMN_KEY,
      width: fillerWidth,
      className: "dtable-filler-cell",
      render: () => null,
    };
    // 填充列必须插在右固定列之前, 否则右固定列不再位于数组末尾
    const next = [...assembledColumns];
    const insertAt = next.findIndex((column) => column.fixed === "right");
    next.splice(insertAt < 0 ? next.length : insertAt, 0, filler);
    return next;
  }, [assembledColumns, resizeEnabled, containerWidth, contentWidth]);

  // scroll.y: 传入 height 时固定使用该高度, 否则按容器实际高度自动计算;
  // 容器未就绪(高度 0)时退化为 undefined 避免塌陷; bordered 时上下边框各 1px, 减 2 防滚动条
  const scrollHeight = height ?? availableHeight;
  const scrollConfig = useMemo(() => {
    const y = scrollHeight > 0 ? (bordered ? scrollHeight - 2 : scrollHeight) : undefined;
    // 关闭拖动时保持原有 auto 布局(x = max-content), 不做破坏性变更
    if (!resizeEnabled) return { x: "max-content" as const, y };
    const hasFiller = containerWidth - contentWidth > 1;
    return { x: hasFiller ? containerWidth : contentWidth, y };
  }, [resizeEnabled, scrollHeight, bordered, containerWidth, contentWidth]);

  // 展开行配置: columnWidth=40 给展开按钮列保留足够空间, 避免 antd 版本升级后按钮被压缩
  const expandableConfig = useMemo(() => {
    if (expandable) return { ...expandable, columnWidth: 40 };
    return { columnWidth: 40 };
  }, [expandable]);

  const mergedComponents = useMemo(() => {
    if (!resizeEnabled) return components;
    return {
      ...components,
      header: { ...components?.header, cell: ResizableHeaderCell },
    };
  }, [components, resizeEnabled]);

  // 行点击勾选: 与调用方自己的 onRow 合并, 不覆盖
  // 点整行勾选仍限定在多选模式内: 复选框常显后勾一下就能进入模式, 不必让普通浏览时误选
  const rowClickEnabled = Boolean(selectionConfig?.rowClickSelect) && isSelectMode;
  const ignoreRowClickSelector = selectionConfig?.ignoreRowClickSelector;
  const mergedOnRow = useCallback(
    (record: RecordType, index?: number) => {
      const userProps = onRow?.(record, index) ?? {};
      if (!rowClickEnabled) return userProps;
      return {
        ...userProps,
        className: userProps.className ? `${userProps.className} dtable-row-selectable` : "dtable-row-selectable",
        onClick: (event: React.MouseEvent<HTMLElement>) => {
          userProps.onClick?.(event);
          if (shouldIgnoreRowClick(event, { extraSelector: ignoreRowClickSelector, rowElement: event.currentTarget })) {
            return;
          }
          toggleRow(record);
        },
      };
    },
    [onRow, rowClickEnabled, ignoreRowClickSelector, toggleRow]
  );

  const handleColumnConfigChange = useCallback(
    (newConfigs: ColumnConfig[]) => {
      moveColumn(newConfigs);
    },
    [moveColumn]
  );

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
                    totalCount={selectedCount}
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
          columnSettingConfig={columnSettingConfig}
        />
      </Flex>
    ),
    [
      isSelectMode,
      handleOpenSelectMode,
      handleCloseSelectMode,
      selectedRows,
      selectedCount,
      rowKey,
      columnConfigs,
      selectionConfig,
      columns,
      paginationConfig,
      extraActionRender,
      handleColumnConfigChange,
      handleResetColumnConfig,
      handleSelectedRowsChange,
      columnSettingConfig,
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
      <div ref={tableContainerRef} style={{ width: "100%", height: "100%", minHeight: 0, position: "relative" }}>
        <Table<RecordType>
          {...restProps}
          size={size}
          bordered={bordered}
          rowKey={rowKey}
          columns={tableColumns}
          dataSource={dataSource}
          showSorterTooltip={false}
          pagination={false}
          scroll={scrollConfig}
          tableLayout={resizeEnabled ? "fixed" : undefined}
          components={mergedComponents}
          expandable={expandableConfig}
          footer={footerRender}
          onRow={mergedOnRow}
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
