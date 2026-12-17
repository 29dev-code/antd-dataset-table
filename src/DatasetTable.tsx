import { Checkbox, ConfigProvider, Table } from "antd";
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
import {
  ACTION_COLUMN_MAX_WIDTH,
  ACTION_COLUMN_MIN_WIDTH,
  ACTION_COLUMN_WIDTH,
  applyColumnConfig,
  EXPAND_COLUMN_WIDTH,
  INDEX_COLUMN_WIDTH,
  insertFillerColumn,
  sumColumnWidths,
  toAntdColumns,
  withCellAlign,
} from "./columns";
import ResizableHeaderCell from "./ResizableHeaderCell";
import { shouldIgnoreRowClick } from "./rowClick";
import { ensureTableStyles } from "./style";
import TableFooter from "./TableFooter";
import type {
  ColumnItem,
  ColumnSettingConfig,
  PaginationConfig,
  ResizeConfig,
  SelectionConfig,
} from "./types";
import { MAX_COLUMN_WIDTH, MIN_COLUMN_WIDTH } from "./types";
import { useActionColumnWidth } from "./useActionColumnWidth";
import { useColumnConfig } from "./useColumnConfig";
import { useColumnResize } from "./useColumnResize";
import { useSelection } from "./useSelection";
import { useTableHeight, useTableWidth } from "./useTableHeight";

interface DatasetTableProps<RecordType> extends Omit<
  TableProps<RecordType>,
  "rowKey" | "columns" | "rowSelection" | "pagination" | "sticky" | "showSorterTooltip" | "scroll" | "tableLayout"
> {
  name?: string;
  rowKey?: keyof RecordType;
  columns: ColumnItem<RecordType>[];
  selectionConfig?: SelectionConfig<RecordType>;
  rowActionRender?: (record: RecordType) => React.ReactNode;
  /** 操作列宽度; 不传时按当前页内容自适应, 传数值则固定宽度 */
  actionColumnWidth?: number;
  paginationConfig?: PaginationConfig;
  extraActionRender?: () => React.ReactNode;
  onSortChange?: (sortKey?: string) => void;
  /** 固定表格滚动区高度(scroll.y); 不传时按容器实际高度自动计算 */
  height?: number;
  /** 自动模式下让表格外框铺满容器并把页脚顶到底部; 显式传 height 时不生效, 默认 true */
  fillHeight?: boolean;
  /** 列宽拖动; 开启后表格切换为 fixed 布局(必须, 否则列宽只当 min-width 用) */
  resizable?: boolean | ResizeConfig;
  /** 列设置面板配置 */
  columnSettingConfig?: ColumnSettingConfig;
}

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
    actionColumnWidth,
    paginationConfig,
    extraActionRender,
    onSortChange,
    size = "middle",
    bordered,
    height,
    fillHeight = true,
    resizable,
    columnSettingConfig,
    components,
    onRow,
    styles,
    ...restProps
  } = props;

  const resizeEnabled = Boolean(resizable);
  const resizeOptions = typeof resizable === "object" ? resizable : undefined;
  const isEmpty = !dataSource?.length;

  // 悬停/拖动态样式只注入一次
  useLayoutEffect(() => {
    ensureTableStyles();
  }, []);

  const { configs: columnConfigs, widthMap, commitWidth, resetWidth, moveColumn, reset } = useColumnConfig({
    storageKey: name ? `table-column-${name}` : null,
    columns,
  });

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
  const { availableHeight, sectionHeight } = useTableHeight(tableContainerRef, { size });
  // 是否固定表头会决定 antd 用哪个节点做滚动容器, 变化时重新测量宽度
  const containerWidth = useTableWidth(tableContainerRef, `${availableHeight}-${height ?? ""}-${isSelectMode}`);

  const { startResize, resetColumnWidth } = useColumnResize({
    containerRef: tableContainerRef,
    enabled: resizeEnabled,
    minWidth: resizeOptions?.minWidth ?? MIN_COLUMN_WIDTH,
    maxWidth: resizeOptions?.maxWidth ?? MAX_COLUMN_WIDTH,
    getColumnMinWidth: resizeOptions?.getColumnMinWidth,
    onCommit: commitWidth,
    onReset: resetWidth,
  });

  // 列宽变化(拖动结束 / 双击复位 / 重置)后通知外部, 首帧跳过
  const widthSignature = useMemo(
    () => columnConfigs.map((config) => `${config.key}:${config.width ?? ""}`).join("|"),
    [columnConfigs]
  );
  const resizeOptionsRef = useRef(resizeOptions);
  resizeOptionsRef.current = resizeOptions;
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

  // 复选框并进序号列(不单独占一列), 所以关闭多选时列宽列数都不变, 切换不会推走表格.
  // 例外: forcedSelectMode 下多选常开、不会来回切, 才能安全地多给一列专门放复选框.
  const dedicatedSelectColumn = Boolean(selectionConfig?.forcedSelectMode);
  const inlineCheckbox = isSelectMode && !dedicatedSelectColumn;

  const renderRowCheckbox = useCallback(
    (record: RecordType, rowIndex: number) => (
      <Checkbox
        className="dts-checkbox"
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
        className="dts-checkbox"
        checked={allPageSelected}
        indeterminate={somePageSelected}
        onChange={toggleAllPage}
        aria-label="全选当前页"
      />
    ),
    [allPageSelected, somePageSelected, toggleAllPage]
  );

  const indexColumn = useMemo<ColumnType<RecordType>>(() => {
    // 序号与复选框共用一格, 靠 CSS 交叉淡入淡出切换, 两者叠在同一个网格格里居中, 切换不产生位移
    const cell = (content: React.ReactNode, checkbox: React.ReactNode) => (
      <span className="dts-index-cell" data-select={inlineCheckbox}>
        <span className="dts-index-num">{content}</span>
        <span className="dts-index-check">{checkbox}</span>
      </span>
    );

    return withCellAlign<RecordType>(
      {
        key: "__index__",
        title: cell("序号", headerCheckbox),
        dataIndex: "index",
        width: INDEX_COLUMN_WIDTH,
        fixed: "left",
        render: (_value: unknown, record: RecordType, rowIndex: number) =>
          cell(rowIndex + 1, renderRowCheckbox(record, rowIndex)),
      },
      { headerAlign: "center", bodyAlign: "center" }
    );
  }, [inlineCheckbox, headerCheckbox, renderRowCheckbox]);

  const selectColumn = useMemo<ColumnType<RecordType> | null>(() => {
    if (!dedicatedSelectColumn) return null;
    return withCellAlign<RecordType>(
      {
        key: "__select__",
        title: headerCheckbox,
        width: 32,
        fixed: "left",
        className: "dts-select-cell",
        render: (_value: unknown, record: RecordType, rowIndex: number) => renderRowCheckbox(record, rowIndex),
      },
      { headerAlign: "center", bodyAlign: "center" }
    );
  }, [dedicatedSelectColumn, headerCheckbox, renderRowCheckbox]);

  // 操作列由组件内部生成, 宽度默认按当前页内容量出来(见 useActionColumnWidth), 传 actionColumnWidth 则固定
  const resolvedActionWidth = useActionColumnWidth({
    containerRef: tableContainerRef,
    enabled: Boolean(rowActionRender),
    fixedWidth: actionColumnWidth,
    fallback: ACTION_COLUMN_WIDTH,
    minWidth: ACTION_COLUMN_MIN_WIDTH,
    maxWidth: ACTION_COLUMN_MAX_WIDTH,
    dataSource,
    rowActionRender,
    size,
    bordered,
  });

  const actionColumn = useMemo<ColumnType<RecordType> | null>(() => {
    if (!rowActionRender) return null;
    return withCellAlign<RecordType>(
      {
        key: "action",
        title: "操作",
        dataIndex: "action",
        width: resolvedActionWidth,
        fixed: "right",
        // 操作列整列不参与"点行勾选", 避免误触
        onCell: () => ({ "data-row-select-ignore": true }) as React.HTMLAttributes<HTMLTableCellElement>,
        // 包一层 nowrap 收缩容器: 内容不被列宽挤压, 组件才能量到真实内容宽度
        render: (_value, record) => <span className="dts-action-inner">{rowActionRender(record)}</span>,
      },
      // 表头居中、表体靠左: 各行按钮数量不同时, 左侧对齐更整齐
      { headerAlign: "center", bodyAlign: "left" }
    );
  }, [rowActionRender, resolvedActionWidth]);

  const dataColumns = useMemo(() => toAntdColumns(columns), [columns]);

  const builtColumns = useMemo(
    () =>
      applyColumnConfig(dataColumns, columnConfigs, {
        resizeEnabled,
        onResizeStart: startResize,
        onResizeReset: resetColumnWidth,
      }),
    [dataColumns, columnConfigs, resizeEnabled, startResize, resetColumnWidth]
  );

  // 列管线最终组装: [选择列][展开列] + 序号列 + 用户列 + (填充列) + 操作列
  const assembledColumns = useMemo<ColumnsType<RecordType>>(() => {
    const allColumns: ColumnsType<RecordType> = [];
    if (selectColumn) allColumns.push(selectColumn);
    allColumns.push(indexColumn, ...builtColumns);
    if (actionColumn) allColumns.push(actionColumn);
    return allColumns;
  }, [selectColumn, indexColumn, builtColumns, actionColumn]);

  // 内容宽度(不含填充列): fixed 布局下 scroll.x 与填充列都要靠它算准.
  // 展开列由 antd 自动插入(见 @rc-component/table Table.js:153), 不在 columns 里但占宽度,
  // 漏算这 40px 浏览器就会把差额摊给所有列, 固定列的 sticky 偏移随之整体错位.
  const prefixWidth = expandable?.expandedRowRender ? EXPAND_COLUMN_WIDTH : 0;
  const contentWidth = useMemo(() => sumColumnWidths(assembledColumns, prefixWidth), [assembledColumns, prefixWidth]);

  // 内容不足容器时补一列填充, 让表格宽度精确等于容器宽度(否则浏览器摊薄列宽, 固定列偏移会错位)
  const fillerWidth = containerWidth - contentWidth;
  const hasFiller = resizeEnabled && fillerWidth > 1;

  const tableColumns = useMemo<ColumnsType<RecordType>>(
    () => (hasFiller ? insertFillerColumn(assembledColumns, fillerWidth) : assembledColumns),
    [assembledColumns, hasFiller, fillerWidth]
  );

  // scroll.y: 传入 height 时固定使用该高度, 否则按容器实际高度自动计算;
  // 容器未就绪(高度 0)时退化为 undefined 避免塌陷; bordered 时上下边框各 1px, 减 2 防滚动条
  const scrollHeight = height ?? availableHeight;
  const scrollConfig = useMemo(() => {
    const y = scrollHeight > 0 ? (bordered ? scrollHeight - 2 : scrollHeight) : undefined;
    // 关闭拖动时保持原有 auto 布局(x = max-content), 不做破坏性变更
    if (!resizeEnabled) return { x: "max-content" as const, y };
    return { x: hasFiller ? containerWidth : contentWidth, y };
  }, [resizeEnabled, scrollHeight, bordered, hasFiller, containerWidth, contentWidth]);

  // 自动高度下给 .ant-table-container 一个最小高度, 把页脚顶到容器底部.
  // 用 antd 公开的 styles.section, 不依赖内部类名; 显式传 height 时保持原行为.
  const fillSectionHeight =
    fillHeight && height === undefined && sectionHeight > 0 ? sectionHeight - (bordered ? 2 : 0) : undefined;

  const mergedStyles = useMemo<DatasetTableProps<RecordType>["styles"]>(() => {
    if (!fillSectionHeight) return styles;

    const sectionStyle: React.CSSProperties = { minHeight: fillSectionHeight };
    if (typeof styles === "function") {
      return (info) => {
        const resolved = styles(info) ?? {};
        return { ...resolved, section: { ...resolved.section, ...sectionStyle } };
      };
    }
    return { ...styles, section: { ...styles?.section, ...sectionStyle } };
  }, [styles, fillSectionHeight]);

  // 展开行配置: columnWidth=40 给展开按钮列保留足够空间, 避免 antd 版本升级后按钮被压缩
  const expandableConfig = useMemo(() => {
    if (expandable) return { ...expandable, columnWidth: EXPAND_COLUMN_WIDTH };
    return { columnWidth: EXPAND_COLUMN_WIDTH };
  }, [expandable]);

  const mergedComponents = useMemo(() => {
    if (!resizeEnabled) return components;
    return {
      ...components,
      header: { ...components?.header, cell: ResizableHeaderCell },
    };
  }, [components, resizeEnabled]);

  // 行点击勾选: 多选模式下默认开启, 显式传 rowClickSelect: false 可关闭; 与调用方自己的 onRow 合并, 不覆盖.
  // 仍限定在 isSelectMode 内, 避免普通浏览时误选(模式可点复选框或"开启多选"进入)
  const rowClickEnabled = selectionConfig?.rowClickSelect !== false && isSelectMode;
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

  // sortKey 格式: "field" 升序, "-field" 降序, undefined 取消排序
  const handleTableChange = useCallback(
    (
      _pagination: TablePaginationConfig,
      _filters: Record<string, FilterValue | null>,
      sorter: SorterResult<RecordType> | SorterResult<RecordType>[],
      extra: TableCurrentDataSource<RecordType>
    ) => {
      if (extra.action !== "sort") return;
      // antd 的 sorter 可能是单个对象或数组, 统一取第一个
      const [firstSorter = {}] = Array.isArray(sorter) ? sorter : [sorter];
      if (firstSorter.order === "ascend") onSortChange?.(`${firstSorter.field}`);
      else if (firstSorter.order === "descend") onSortChange?.(`-${firstSorter.field}`);
      else onSortChange?.(undefined);
    },
    [onSortChange]
  );

  // Pagination 主题配置, 缓存引用避免每次 render 新建触发 ConfigProvider 重算
  const paginationTheme = useMemo(() => ({ components: { Pagination: { itemBg: "transparent" } } }), []);

  const footer = (
    <TableFooter<RecordType>
      rowKey={String(rowKey)}
      columns={columns}
      selectionConfig={selectionConfig}
      isSelectMode={isSelectMode}
      selectedRows={selectedRows}
      selectedCount={selectedCount}
      onOpenSelectMode={handleOpenSelectMode}
      onCloseSelectMode={handleCloseSelectMode}
      onSelectedRowsChange={handleSelectedRowsChange}
      extraActionRender={extraActionRender}
      paginationConfig={paginationConfig}
      columnConfigs={columnConfigs}
      onColumnConfigChange={moveColumn}
      onResetColumnConfig={reset}
      columnSettingConfig={columnSettingConfig}
    />
  );

  return (
    <ConfigProvider theme={paginationTheme}>
      <div
        ref={tableContainerRef}
        className="dts-root"
        data-empty={isEmpty ? "true" : undefined}
        style={{ width: "100%", height: "100%", minHeight: 0, position: "relative" }}
      >
        <Table<RecordType>
          {...restProps}
          styles={mergedStyles}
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
          footer={() => footer}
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
