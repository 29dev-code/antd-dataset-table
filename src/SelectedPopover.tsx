import { Button, Flex, Popover, Table } from "antd";
import type { ColumnsType } from "antd/es/table";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";

import { createIndexColumn, DEFAULT_COLUMN_WIDTH, type ColumnItem } from "./types";

// 已选弹窗宽度基准: 覆盖常见 3 列; 列更多时按各列配置宽度扩展, 视口不够再由 maxWidth 收住
const POPOVER_MIN_WIDTH = 480;
const POPOVER_WIDTH_BUFFER = 16;
const POPOVER_INDEX_COLUMN_WIDTH = 60;
const POPOVER_ACTION_COLUMN_WIDTH = 80;

interface SelectedPopoverProps<RecordType> {
  rowKey: string;
  dataColumns: ColumnItem<RecordType>[];
  displayColumnKeys: string[];
  dataSource: RecordType[];
  /** 已选 key 总数; 跨页未加载的记录无法还原成行, 计数以它为准 */
  totalCount?: number;
  onChange?: (items: RecordType[]) => void;
}

// 已选弹窗: 按钮展示已选数量, 弹窗内展示可逐行移除的列表
function SelectedPopoverInner<RecordType extends Record<string, unknown>>({
  rowKey,
  dataColumns,
  displayColumnKeys,
  dataSource,
  totalCount,
  onChange,
}: SelectedPopoverProps<RecordType>) {
  const selectedCount = totalCount ?? dataSource.length;
  const unresolvedCount = Math.max(0, selectedCount - dataSource.length);
  // 用 ref 避免 tableColumns 的 useMemo 因 dataSource/onChange 变化而重建
  // handleRemoveItem 通过 ref 读取最新值, 闭包中 dataSource/onChange 始终是旧的也没关系
  const dataSourceRef = useRef(dataSource);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    dataSourceRef.current = dataSource;
  }, [dataSource]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const handleRemoveItem = useCallback(
    (itemKey: unknown) => {
      onChangeRef.current?.(dataSourceRef.current.filter((item) => item[rowKey] !== itemKey));
    },
    [rowKey]
  );

  const handleRemoveAll = useCallback(() => {
    onChangeRef.current?.([]);
  }, []);

  const indexColumn = useMemo(() => createIndexColumn<RecordType>(), []);

  const visibleColumns = useMemo(() => {
    const keySet = new Set(displayColumnKeys);
    return dataColumns.filter((column) => keySet.has(column.key));
  }, [dataColumns, displayColumnKeys]);

  // 宽度随展示列数与列宽扩展: 列多时弹窗自动变宽, 不用横向滚动看
  const popoverWidth = useMemo(() => {
    let width = POPOVER_INDEX_COLUMN_WIDTH + POPOVER_ACTION_COLUMN_WIDTH;
    for (const column of visibleColumns) {
      width += typeof column.width === "number" ? column.width : DEFAULT_COLUMN_WIDTH;
    }
    return Math.max(POPOVER_MIN_WIDTH, width + POPOVER_WIDTH_BUFFER);
  }, [visibleColumns]);

  const tableColumns = useMemo<ColumnsType<RecordType>>(() => {
    const filteredColumns = visibleColumns.map((column) => ({
      key: column.key,
      title: column.title ?? "",
      dataIndex: column.dataIndex,
    }));

    const actionColumn: ColumnsType<RecordType>[number] = {
      key: "action",
      title: "操作",
      dataIndex: "action",
      width: POPOVER_ACTION_COLUMN_WIDTH,
      fixed: "right",
      render: (_, record) => (
        <Button type="link" size="small" danger onClick={() => handleRemoveItem(record[rowKey])}>
          移除
        </Button>
      ),
    };

    return [indexColumn, ...filteredColumns, actionColumn];
  }, [visibleColumns, indexColumn, handleRemoveItem, rowKey]);

  return (
    <Popover
      destroyOnHidden={true}
      content={
        <Flex vertical gap={8} style={{ width: popoverWidth, maxWidth: "calc(100vw - 48px)", minHeight: 160 }}>
          <Flex flex={1} style={{ overflow: "auto" }}>
            <Table<RecordType>
              rowKey={rowKey}
              size="small"
              sticky={true}
              columns={tableColumns}
              dataSource={dataSource}
              scroll={{ x: "max-content", y: 320 }}
              showSorterTooltip={false}
              pagination={false}
              style={{ width: "100%" }}
            />
          </Flex>
          {unresolvedCount > 0 && (
            <div style={{ fontSize: 12, opacity: 0.55 }}>
              另有 {unresolvedCount} 项来自其他页或尚未加载的数据, 不在下方列表中
            </div>
          )}
          <Button type="primary" danger block onClick={handleRemoveAll}>
            全部移除
          </Button>
        </Flex>
      }
      trigger="click"
    >
      <Button type="default" style={{ width: 160 }}>
        已选择 {selectedCount} 项
      </Button>
    </Popover>
  );
}

// memo 不保留泛型类型, 用 as 断言保留 RecordType 泛型
const SelectedPopover = memo(SelectedPopoverInner) as typeof SelectedPopoverInner;

export default SelectedPopover;
