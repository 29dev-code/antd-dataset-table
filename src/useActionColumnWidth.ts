import { useLayoutEffect, useRef, useState } from "react";

export interface UseActionColumnWidthOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** 是否启用测量(没有操作列时跳过) */
  enabled: boolean;
  /** 外部指定的固定宽度; 传值时完全不测量 */
  fixedWidth?: number;
  /** 测量不到内容(空表 / 首帧)时的兜底宽度 */
  fallback: number;
  minWidth: number;
  maxWidth: number;
  /** 内容变化的触发源: 这四个任意一个变化都重新量一次 */
  dataSource?: unknown;
  rowActionRender?: unknown;
  size?: string;
  bordered?: boolean;
}

/** 单元格左右内边距 + 边框: 取真实计算样式, 不写死 antd token(随 size / bordered 变化) */
function readCellBoxWidth(cell: HTMLElement): number {
  const td = cell.closest("td");
  if (!td) return 0;
  const style = window.getComputedStyle(td);
  const value = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return value("padding-left") + value("padding-right") + value("border-left-width") + value("border-right-width");
}

/**
 * 操作列宽度按内容自适应.
 *
 * fixed 布局下没有数值宽度的列会均分剩余空间, 所以只能先把内容渲染出来再量:
 * 操作列的内容包在 `.dts-action-inner`(inline-block + nowrap) 里, 它收缩到内容宽度,
 * 与列宽无关, 量到的就是内容真实宽度; 加上单元格内边距即可作为列宽.
 * 依赖内容变化源(数据 / 渲染函数 / 尺寸): 只在这些变化后量一次, 且差值 ≤1px 不提交,
 * 量出的宽度本身不会反过来改变内容宽度, 不会形成更新循环.
 */
export function useActionColumnWidth({
  containerRef,
  enabled,
  fixedWidth,
  fallback,
  minWidth,
  maxWidth,
  dataSource,
  rowActionRender,
  size,
  bordered,
}: UseActionColumnWidthOptions): number {
  const [measured, setMeasured] = useState<number | null>(null);
  // 避免 setState 循环: 量到的值先与上次比较, 只有真的变了才提交
  const measuredRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!enabled || fixedWidth !== undefined) return;
    const container = containerRef.current;
    if (!container) return;

    const cells = container.querySelectorAll<HTMLElement>(".dts-action-inner");
    if (cells.length === 0) return;

    let contentWidth = 0;
    for (const cell of cells) {
      const { width } = cell.getBoundingClientRect();
      if (width > contentWidth) contentWidth = width;
    }
    // 空内容或内容未参与布局时保留上一次结果, 避免首帧闪动
    if (contentWidth <= 0) return;

    // +1 吸收亚像素取整: 差 0.5px 就会让按钮折行
    const next = Math.min(maxWidth, Math.max(minWidth, Math.round(contentWidth + readCellBoxWidth(cells[0])) + 1));
    if (measuredRef.current !== null && Math.abs(measuredRef.current - next) <= 1) return;
    measuredRef.current = next;
    setMeasured(next);
  }, [containerRef, enabled, fixedWidth, minWidth, maxWidth, dataSource, rowActionRender, size, bordered]);

  if (fixedWidth !== undefined) return fixedWidth;
  return measured ?? fallback;
}
