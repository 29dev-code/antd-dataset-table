import { useCallback, useEffect, useRef } from "react";

export interface UseColumnResizeOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  enabled: boolean;
  minWidth: number;
  maxWidth: number;
  getColumnMinWidth?: (key: string) => number | undefined;
  /** 拖动结束提交宽度(仅一次) */
  onCommit: (key: string, width: number) => void;
  /** 双击拖动条, 该列回到初始宽度 */
  onReset: (key: string) => void;
}

interface DragContext {
  key: string;
  startX: number;
  startWidth: number;
  currentWidth: number;
  cols: HTMLElement[];
  guide: HTMLDivElement | null;
  containerRect: DOMRect;
  frame: number;
  pendingLeft: number;
  pointerId: number;
}

const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

// 必须用捕获阶段: 拖动条自身对 pointerup 做了 stopPropagation(阻断排序),
// React 的合成事件在根节点冒泡阶段执行, 会连带掐掉 window 上的冒泡监听
const LISTENER_OPTIONS: AddEventListenerOptions = { capture: true };

/**
 * 只取 antd 自己的表格节点: 单元格里可能嵌着别的 table, 一并改宽会误伤.
 * 找不到时退回容器内全部 table(兼容 antd 结构调整).
 */
function collectTables(container: HTMLElement): HTMLTableElement[] {
  const scoped = container.querySelectorAll<HTMLTableElement>(
    ".ant-table-header > table, .ant-table-body > table, .ant-table-content > table, .ant-table-container > table"
  );
  if (scoped.length > 0) return Array.from(scoped);
  return Array.from(container.querySelectorAll<HTMLTableElement>("table"));
}

/**
 * colgroup 只从"第一个有宽度的列"开始生成 <col>, 因此真实下标要减去前缀偏移.
 * 开启拖动时所有列都带宽度(见 DatasetTable 的宽度注入), 正常情况下偏移为 0.
 */
function collectColElements(container: HTMLElement, cellIndex: number, columnCount: number): HTMLElement[] {
  const result: HTMLElement[] = [];
  for (const table of collectTables(container)) {
    const cols = table.querySelectorAll(":scope > colgroup > col");
    if (cols.length === 0) continue;
    const offset = Math.max(0, columnCount - cols.length);
    const target = cols[cellIndex - offset];
    if (target instanceof HTMLElement) result.push(target);
  }
  return result;
}

/**
 * 列宽拖动: 拖动期不触发 React 渲染, 直接写 colgroup 的 col.style.width (表头/表体/固定列副本
 * 全部同步), 松手时一次性提交到配置. 这样 100 行表格也不会有每帧重渲染的开销.
 */
export function useColumnResize(options: UseColumnResizeOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const contextRef = useRef<DragContext | null>(null);
  const teardownRef = useRef<(() => void) | null>(null);

  // 组件卸载时清理未结束的拖动(移除全局监听 / 临时 DOM)
  useEffect(
    () => () => {
      teardownRef.current?.();
    },
    []
  );

  const startResize = useCallback((event: React.PointerEvent<HTMLElement>, columnKey: string) => {
    const { enabled, containerRef, minWidth, maxWidth, getColumnMinWidth, onCommit } = optionsRef.current;
    if (!enabled || event.button !== 0) return;
    // 阻断排序/过滤的点击, 否则一点拖动条就触发排序
    event.preventDefault();
    event.stopPropagation();

    const handle = event.currentTarget as HTMLElement;
    const headerCell = handle.closest("th");
    const container = containerRef.current;
    if (!headerCell || !container) return;

    const row = headerCell.parentElement;
    const cellIndex = row ? Array.prototype.indexOf.call(row.children, headerCell) : -1;
    const columnCount = row ? row.children.length : 0;
    if (cellIndex < 0 || columnCount === 0) return;

    const cols = collectColElements(container, cellIndex, columnCount);
    if (cols.length === 0) return;

    // 清掉可能残留的 min-width: 上一次拖动写过, React 不感知就不会回收.
    // fixed 布局下宽度由 col 的 width 决定, min-width 只会让列无法收窄.
    for (const col of cols) col.style.minWidth = "";

    const scrollArea = container.querySelector<HTMLElement>(".ant-table-container") ?? container;
    const containerRect = scrollArea.getBoundingClientRect();
    const startWidth = headerCell.getBoundingClientRect().width;
    const columnMinWidth = getColumnMinWidth?.(columnKey);
    const limitMin = typeof columnMinWidth === "number" ? Math.max(minWidth, columnMinWidth) : minWidth;

    // 拖动指示线: 直接建 DOM 节点, 不参与 React 渲染
    const guide = document.createElement("div");
    guide.className = "dtable-resize-guide";
    scrollArea.appendChild(guide);

    const context: DragContext = {
      key: columnKey,
      startX: event.clientX,
      startWidth,
      currentWidth: startWidth,
      cols,
      guide,
      containerRect,
      frame: 0,
      pendingLeft: Math.round(event.clientX - containerRect.left),
      pointerId: event.pointerId,
    };
    contextRef.current = context;

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    container.classList.add("dtable-resizing");

    const flush = () => {
      context.frame = 0;
      const width = `${context.currentWidth}px`;
      for (const col of context.cols) col.style.width = width;
      if (context.guide) {
        context.guide.style.transform = `translate3d(${context.pendingLeft}px, 0, 0)`;
      }
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== context.pointerId) return;
      context.currentWidth = clamp(context.startWidth + (moveEvent.clientX - context.startX), limitMin, maxWidth);
      context.pendingLeft = Math.round(moveEvent.clientX - context.containerRect.left);
      // 每帧最多写一次 DOM, 鼠标事件频率再高也不会重复排版
      if (context.frame === 0) context.frame = requestAnimationFrame(flush);
    };

    const finish = (commit: boolean) => {
      if (context.frame !== 0) {
        cancelAnimationFrame(context.frame);
        context.frame = 0;
      }
      window.removeEventListener("pointermove", handlePointerMove, LISTENER_OPTIONS);
      window.removeEventListener("pointerup", handlePointerUp, LISTENER_OPTIONS);
      window.removeEventListener("pointercancel", handlePointerCancel, LISTENER_OPTIONS);
      window.removeEventListener("keydown", handleKeyDown, LISTENER_OPTIONS);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      container.classList.remove("dtable-resizing");
      context.guide?.remove();
      contextRef.current = null;
      teardownRef.current = null;

      if (commit) {
        onCommit(context.key, Math.round(context.currentWidth));
      } else {
        // 取消: 把 DOM 宽度还原, 配置没变, React 侧的 style 也无需更新
        const width = `${context.startWidth}px`;
        for (const col of context.cols) col.style.width = width;
      }
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== context.pointerId) return;
      finish(true);
    };
    const handlePointerCancel = () => finish(false);
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") finish(false);
    };

    window.addEventListener("pointermove", handlePointerMove, LISTENER_OPTIONS);
    window.addEventListener("pointerup", handlePointerUp, LISTENER_OPTIONS);
    window.addEventListener("pointercancel", handlePointerCancel, LISTENER_OPTIONS);
    window.addEventListener("keydown", handleKeyDown, LISTENER_OPTIONS);
    teardownRef.current = () => finish(false);
  }, []);

  const resetColumnWidth = useCallback((event: React.MouseEvent<HTMLElement>, columnKey: string) => {
    event.preventDefault();
    event.stopPropagation();
    optionsRef.current.onReset(columnKey);
  }, []);

  return { startResize, resetColumnWidth };
}
