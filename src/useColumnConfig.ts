import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clampColumnWidth,
  columnItemToConfig,
  normalizeColumnConfigs,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  type ColumnConfig,
  type ColumnFixedType,
  type ColumnItem,
} from "./types";

const STORAGE_VERSION = 2;

interface StoredPayload {
  version: number;
  columns: ColumnConfig[];
}

interface UseColumnConfigOptions<RecordType> {
  /** localStorage key; 为空时不持久化 */
  storageKey: string | null;
  columns: ColumnItem<RecordType>[];
}

function isColumnConfig(value: unknown): value is ColumnConfig {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<ColumnConfig>;
  return typeof candidate.key === "string";
}

function readStoredConfigs(storageKey: string | null): ColumnConfig[] | null {
  if (!storageKey || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    // v1 是裸数组, v2 是 { version, columns }
    const list = Array.isArray(parsed) ? parsed : (parsed as Partial<StoredPayload> | null)?.columns;
    if (!Array.isArray(list)) return null;
    const valid = list.filter(isColumnConfig).map((item) => ({
      key: item.key,
      title: String(item.title ?? ""),
      visible: item.visible !== false,
      width: typeof item.width === "number" ? clampColumnWidth(item.width, MIN_COLUMN_WIDTH, MAX_COLUMN_WIDTH) : undefined,
      fixed: item.fixed === "left" || item.fixed === "right" ? (item.fixed as ColumnFixedType) : undefined,
    }));
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

/**
 * 以 columns 为准做 left-join: 存储项优先(保留顺序/显隐/宽度/固定), 缺失列按其在 columns 中的
 * 相对位置插入. 这样新增列不需要用户点"重置"就会出现.
 */
function reconcileConfigs<RecordType>(stored: ColumnConfig[] | null, columns: ColumnItem<RecordType>[]): ColumnConfig[] {
  const columnMap = new Map(columns.map((column) => [String(column.key), column]));
  if (!stored) return normalizeColumnConfigs(columns.map(columnItemToConfig));

  const result: ColumnConfig[] = [];
  const existedKeySet = new Set<string>();
  for (const item of stored) {
    const column = columnMap.get(item.key);
    if (!column) continue;
    existedKeySet.add(item.key);
    // 标题跟随 columns 更新, 其余字段以用户配置为准
    result.push({ ...item, title: String(column.title ?? item.title) });
  }

  columns.forEach((column, index) => {
    const key = String(column.key);
    if (existedKeySet.has(key)) return;
    // 找 columns 中位于它之前、且已存在于结果里的最近一列作为插入锚点
    let anchorKey: string | null = null;
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const previousKey = String(columns[cursor].key);
      if (existedKeySet.has(previousKey)) {
        anchorKey = previousKey;
        break;
      }
    }
    const config = columnItemToConfig(column);
    if (anchorKey === null) {
      result.unshift(config);
    } else {
      const anchorIndex = result.findIndex((item) => item.key === anchorKey);
      result.splice(anchorIndex + 1, 0, config);
    }
    existedKeySet.add(key);
  });

  return normalizeColumnConfigs(result);
}

function writeStoredConfigs(storageKey: string | null, configs: ColumnConfig[]) {
  if (!storageKey || typeof window === "undefined") return;
  try {
    const payload: StoredPayload = { version: STORAGE_VERSION, columns: configs };
    window.localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // 静默失败, 避免存储满或隐私模式禁用时崩溃
  }
}

/**
 * 列配置的唯一真相: 顺序 / 显隐 / 宽度 / 固定, 外加持久化.
 * 数组的物理顺序恒等于渲染顺序(已按固定区稳定分区), 面板三区由它派生.
 */
export function useColumnConfig<RecordType>({ storageKey, columns }: UseColumnConfigOptions<RecordType>) {
  const [configs, setConfigs] = useState<ColumnConfig[]>(() => reconcileConfigs(readStoredConfigs(storageKey), columns));

  // columns prop 变化(增删列): 用 render 期 setState 同步, 避免 set-state-in-effect
  const columnKeys = useMemo(() => columns.map((column) => String(column.key)).join(","), [columns]);
  const [previousColumnKeys, setPreviousColumnKeys] = useState(columnKeys);
  if (columnKeys !== previousColumnKeys) {
    setPreviousColumnKeys(columnKeys);
    setConfigs((previous) => reconcileConfigs(previous, columns));
  }

  const configsRef = useRef(configs);
  configsRef.current = configs;
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  useEffect(() => {
    writeStoredConfigs(storageKey, configs);
  }, [configs, storageKey]);

  /** 拖动过程中的高频更新只写 DOM(见 useColumnResize), 结束/复位时才提交到这里, 避免整表重渲染 */
  const commitWidth = useCallback((key: string, width: number) => {
    setConfigs((previous) => {
      const target = previous.find((item) => item.key === key);
      if (!target || target.width === width) return previous;
      return previous.map((item) => (item.key === key ? { ...item, width } : item));
    });
  }, []);

  /** 跨区拖动: 改 fixed 后重新分区, 天然落到目标区的正确位置 */
  const moveColumn = useCallback((nextConfigs: ColumnConfig[]) => {
    setConfigs(normalizeColumnConfigs(nextConfigs));
  }, []);

  /** 双击拖动条: 该列宽度回到 columns 定义的初始值 */
  const resetWidth = useCallback((key: string) => {
    setConfigs((previous) =>
      previous.map((item) => {
        if (item.key !== key) return item;
        const column = columnsRef.current.find((candidate) => String(candidate.key) === key);
        const initial = column && typeof column.width === "number" ? column.width : undefined;
        return { ...item, width: initial };
      })
    );
  }, []);

  const reset = useCallback(() => {
    setConfigs(normalizeColumnConfigs(columnsRef.current.map(columnItemToConfig)));
  }, []);

  const widthMap = useMemo(() => {
    const map: Record<string, number> = {};
    configs.forEach((item) => {
      if (typeof item.width === "number") map[item.key] = item.width;
    });
    return map;
  }, [configs]);

  return {
    configs,
    widthMap,
    commitWidth,
    resetWidth,
    moveColumn,
    reset,
  };
}
