import type { TableRowSelection } from "antd/es/table/interface";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SelectionConfig } from "./types";

interface UseSelectionOptions<RecordType> {
  selectionConfig?: SelectionConfig<RecordType>;
  dataSource?: readonly RecordType[];
  rowKey: keyof RecordType;
}

/**
 * 多选逻辑: 完全受控的选中状态 + 跨页累积的 key→record 映射.
 * 外部通过 selectionConfig.selectedRowKeys 传入选中项, 勾选变化经 onChange 通知父组件.
 */
export function useSelection<RecordType extends Record<keyof RecordType, unknown>>(options: UseSelectionOptions<RecordType>) {
  const { selectionConfig, dataSource, rowKey } = options;

  // forcedSelectMode 为 true 时强制开启多选, 挂载后不可关闭
  const [isSelectMode, setIsSelectMode] = useState(selectionConfig?.forcedSelectMode ?? false);

  // antd 的 rowSelection.onChange 第二参(selectedRows)在分页时只包含当前页的记录.
  // 用 Map 累积所有跨页选中的 key→record 映射, 避免翻页后丢失已选数据.
  const [selectedRecordMap, setSelectedRecordMap] = useState<Map<React.Key, RecordType>>(new Map());

  const selectedRows = useMemo(
    () =>
      (selectionConfig?.selectedRowKeys ?? [])
        .map((key) => selectedRecordMap.get(key))
        .filter((item): item is RecordType => item != null),
    [selectionConfig, selectedRecordMap]
  );

  const rowSelection: TableRowSelection<RecordType> | undefined = useMemo(() => {
    // selectionConfig 被移除时(如外部条件渲染)同时退出多选, 避免复选框列残留
    if (!isSelectMode || !selectionConfig) return undefined;
    return {
      selectedRowKeys: selectionConfig?.selectedRowKeys ?? [],
      preserveSelectedRowKeys: true,
      columnWidth: 32,
      onChange: (newKeys: React.Key[], newItems: RecordType[]) => {
        const nextMap = new Map(selectedRecordMap);
        const newKeySet = new Set(newKeys);
        const previousKeySet = new Set(selectionConfig?.selectedRowKeys ?? []);
        // 移除取消选中的 key
        for (const key of selectionConfig?.selectedRowKeys ?? []) {
          if (!newKeySet.has(key)) {
            nextMap.delete(key);
          }
        }
        // 添加新选中的记录
        for (const item of newItems) {
          const itemKey = item[rowKey] as React.Key;
          if (!previousKeySet.has(itemKey)) {
            nextMap.set(itemKey, item);
          }
        }
        setSelectedRecordMap(nextMap);
        selectionConfig?.onChange?.(Array.from(nextMap.values()));
      },
    };
  }, [isSelectMode, selectionConfig, selectedRecordMap, rowKey]);

  // 外部 selectedRowKeys 变化时同步 selectedRecordMap
  // 用于支持父组件直接修改选中项(如 inline edit 自动勾选)的场景
  const prevControlledKeysRef = useRef<React.Key[]>([]);
  useEffect(() => {
    if (!selectionConfig || !dataSource) return;
    const externalKeys = selectionConfig.selectedRowKeys ?? [];
    const prevKeys = prevControlledKeysRef.current;
    // 相同 keys 跳过, 避免 rowSelection.onChange 触发的重渲染再次执行
    if (prevKeys.length === externalKeys.length && prevKeys.every((k, i) => k === externalKeys[i])) {
      return;
    }
    prevControlledKeysRef.current = [...externalKeys];
    setSelectedRecordMap((prev) => {
      const next = new Map<React.Key, RecordType>();
      for (const key of externalKeys) {
        const existing = prev.get(key);
        if (existing) {
          next.set(key, existing);
        } else if (dataSource) {
          const record = dataSource.find((item) => item[rowKey] === key);
          if (record) next.set(key, record);
        }
      }
      return next;
    });
  }, [selectionConfig, dataSource, rowKey]);

  const handleSelectedRowsChange = useCallback(
    (newItems: RecordType[]) => {
      // 从 SelectedPopover 来的变更包含完整的记录列表, 重建 Map
      const nextMap = new Map<React.Key, RecordType>();
      newItems.forEach((item) => {
        nextMap.set(item[rowKey] as React.Key, item);
      });
      setSelectedRecordMap(nextMap);
      selectionConfig?.onChange?.(Array.from(nextMap.values()));
    },
    [rowKey, selectionConfig]
  );

  const handleOpenSelectMode = useCallback(() => {
    setIsSelectMode(true);
  }, []);

  const handleCloseSelectMode = useCallback(() => {
    setIsSelectMode(false);
    setSelectedRecordMap(new Map());
    selectionConfig?.onChange?.([]);
  }, [selectionConfig]);

  return {
    isSelectMode,
    handleOpenSelectMode,
    handleCloseSelectMode,
    selectedRows,
    handleSelectedRowsChange,
    rowSelection,
  };
}
