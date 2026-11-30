import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SelectionConfig } from "./types";

interface UseSelectionOptions<RecordType> {
  selectionConfig?: SelectionConfig<RecordType>;
  dataSource?: readonly RecordType[];
  rowKey: keyof RecordType;
}

const EMPTY_KEYS: React.Key[] = [];

/** keys → 稳定签名, 用作 memo 依赖, 避免父组件每次新建数组导致的无效重算 */
function toKeySignature(keys: React.Key[]): string {
  return keys.join("\u0001");
}

/**
 * 多选逻辑.
 *
 * 契约: selectedRowKeys 是唯一真相(含跨页未加载的记录), 内部 Map 只是 record 缓存,
 * 用于把 keys 还原成记录给 batchActionRender / 已选弹窗用. 所有入口(复选框 / 行点击 /
 * 弹窗移除 / 全选)都走同一个 commit 通道, 不存在第二份状态.
 */
export function useSelection<RecordType extends Record<keyof RecordType, unknown>>(options: UseSelectionOptions<RecordType>) {
  const { selectionConfig, dataSource, rowKey } = options;

  // forcedSelectMode 为 true 时强制开启多选, 挂载后不可关闭
  const [isSelectMode, setIsSelectMode] = useState(selectionConfig?.forcedSelectMode ?? false);

  const selectedKeys = selectionConfig?.selectedRowKeys ?? EMPTY_KEYS;
  const keySignature = toKeySignature(selectedKeys);

  const keysRef = useRef<React.Key[]>(selectedKeys);
  keysRef.current = selectedKeys;
  const selectModeRef = useRef(isSelectMode);
  selectModeRef.current = isSelectMode;
  const configRef = useRef(selectionConfig);
  configRef.current = selectionConfig;

  // key → record 缓存, 放 ref 避免每次勾选都换 rowSelection 对象身份(会触发整表重渲染)
  const recordMapRef = useRef<Map<React.Key, RecordType>>(new Map());

  // 当前页数据索引: 用于把外部传入但缓存里没有的 key 解析成记录
  const dataSourceIndex = useMemo(() => {
    const map = new Map<React.Key, RecordType>();
    for (const record of dataSource ?? []) {
      map.set(record[rowKey] as React.Key, record);
    }
    return map;
  }, [dataSource, rowKey]);
  const dataSourceIndexRef = useRef(dataSourceIndex);
  dataSourceIndexRef.current = dataSourceIndex;

  // 外部 keys 变化(含跨页回填)时清理缓存: 丢弃已取消的 key, 补齐能从当前页解析到的记录
  useEffect(() => {
    const next = new Map<React.Key, RecordType>();
    for (const key of keysRef.current) {
      const record = recordMapRef.current.get(key) ?? dataSourceIndexRef.current.get(key);
      if (record) next.set(key, record);
    }
    recordMapRef.current = next;
  }, [keySignature, dataSourceIndex]);

  const commit = useCallback((nextKeys: React.Key[]) => {
    // 复选框常显: 用户直接勾选即视为要批量操作, 自动进入多选模式(页面不产生任何布局变化)
    if (nextKeys.length > 0 && !selectModeRef.current) setIsSelectMode(true);
    const nextMap = new Map<React.Key, RecordType>();
    for (const key of nextKeys) {
      const record = recordMapRef.current.get(key) ?? dataSourceIndexRef.current.get(key);
      // 解析不到记录的 key 仍然保留在 keys 里(它是真相), 只是拿不到 record
      if (record) nextMap.set(key, record);
    }
    recordMapRef.current = nextMap;
    configRef.current?.onChange?.(Array.from(nextMap.values()), nextKeys);
  }, []);

  const pageKeys = useMemo(
    () => (dataSource ?? []).map((record) => record[rowKey] as React.Key),
    [dataSource, rowKey]
  );
  const pageKeysRef = useRef<React.Key[]>(pageKeys);
  pageKeysRef.current = pageKeys;

  // 上一次单点勾选的锚点, 用于 shift 连选
  const lastToggledKeyRef = useRef<React.Key | null>(null);

  /**
   * 行点击 / 复选框共用: 按 key 切换勾选.
   * shiftKey 为 true 时按当前页顺序把锚点到当前行之间的行全部选中.
   */
  const toggleRow = useCallback(
    (record: RecordType, options?: { shiftKey?: boolean }) => {
      const key = record[rowKey] as React.Key;
      const nextSet = new Set(keysRef.current);

      const anchorKey = lastToggledKeyRef.current;
      if (options?.shiftKey && anchorKey != null) {
        const pageKeysCurrent = pageKeysRef.current;
        const from = pageKeysCurrent.indexOf(anchorKey);
        const to = pageKeysCurrent.indexOf(key);
        if (from >= 0 && to >= 0) {
          const [start, end] = from <= to ? [from, to] : [to, from];
          for (let index = start; index <= end; index += 1) nextSet.add(pageKeysCurrent[index]);
          lastToggledKeyRef.current = key;
          commit(Array.from(nextSet));
          return;
        }
      }

      if (nextSet.has(key)) nextSet.delete(key);
      else nextSet.add(key);
      lastToggledKeyRef.current = key;
      commit(Array.from(nextSet));
    },
    [commit, rowKey]
  );

  const selectedKeySet = useMemo(
    () => new Set(keysRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keySignature]
  );

  const allPageSelected = pageKeys.length > 0 && pageKeys.every((key) => selectedKeySet.has(key));
  const somePageSelected = !allPageSelected && pageKeys.some((key) => selectedKeySet.has(key));

  const toggleAllPage = useCallback(() => {
    const nextSet = new Set(keysRef.current);
    if (allPageSelected) pageKeysRef.current.forEach((key) => nextSet.delete(key));
    else pageKeysRef.current.forEach((key) => nextSet.add(key));
    lastToggledKeyRef.current = null;
    commit(Array.from(nextSet));
  }, [allPageSelected, commit]);

  /** 可解析到的记录; 跨页未加载的记录还原不了, 数量以 selectedCount 为准 */
  const selectedRows = useMemo(() => {
    const rows: RecordType[] = [];
    for (const key of keysRef.current) {
      const record = recordMapRef.current.get(key) ?? dataSourceIndex.get(key);
      if (record) rows.push(record);
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySignature, dataSourceIndex]);

  const handleSelectedRowsChange = useCallback(
    (nextRecords: RecordType[]) => {
      // 已选弹窗移除单条 / 全部移除: 以传入的记录列表为准重建
      commit(nextRecords.map((record) => record[rowKey] as React.Key));
    },
    [commit, rowKey]
  );

  const handleOpenSelectMode = useCallback(() => {
    setIsSelectMode(true);
  }, []);

  const handleCloseSelectMode = useCallback(() => {
    setIsSelectMode(false);
    recordMapRef.current = new Map();
    lastToggledKeyRef.current = null;
    configRef.current?.onChange?.([], []);
  }, []);

  return {
    isSelectMode,
    handleOpenSelectMode,
    handleCloseSelectMode,
    selectedRows,
    selectedCount: selectedKeys.length,
    toggleRow,
    handleSelectedRowsChange,
    selectedKeySet,
    allPageSelected,
    somePageSelected,
    toggleAllPage,
  };
}
