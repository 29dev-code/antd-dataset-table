import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface UseTableHeightOptions {
  size?: "small" | "medium" | "middle" | "large";
}

export interface TableHeights {
  /** 表体可用高度(scroll.y), 已扣除表头与页脚 */
  availableHeight: number;
  /** 表头 + 表体应有的高度(不含页脚), 用于把页脚顶到容器底部 */
  sectionHeight: number;
}

const DEFAULT_HEIGHTS: Record<string, { headerHeight: number; footerHeight: number }> = {
  small: { headerHeight: 39, footerHeight: 56 },
  // medium 与 middle 同档(antd v6 新旧命名), 估算值保持一致
  medium: { headerHeight: 47, footerHeight: 56 },
  middle: { headerHeight: 47, footerHeight: 56 },
  large: { headerHeight: 55, footerHeight: 56 },
};

// 首帧测量必须在绘制前完成才能避免闪烁, 用 useLayoutEffect;
// SSR 环境无 DOM, 降级为 useEffect(不产生闪烁问题)
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * 自动计算表格可用高度.
 * 首次在绘制前实测 thead / footer 真实高度避免闪烁, 后续用 requestAnimationFrame 节流,
 * 实测不到时用按 size 的估算值兜底, 自定义主题或 antd 版本升级时自动适配.
 *
 * 同时返回 sectionHeight(表头 + 表体), 调用方可用它给 .ant-table-container 设 minHeight,
 * 让页脚贴住容器底部; antd 没有暴露表体滚动容器的高度入口, 这是不碰内部结构的做法.
 */
export function useTableHeight(containerRef: React.RefObject<HTMLDivElement | null>, options: UseTableHeightOptions = {}) {
  const { size = "middle" } = options;
  const fallback = DEFAULT_HEIGHTS[size] || DEFAULT_HEIGHTS.middle;
  const [heights, setHeights] = useState<TableHeights>({ availableHeight: 0, sectionHeight: 0 });
  const rafRef = useRef<number>(0);
  const isFirstRef = useRef(true);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;

    const container = containerRef.current;
    if (!container) return;

    // 取不到 DOM 高度时用估算值兜底
    const getUsedHeights = () => {
      const thead = container.querySelector(".ant-table-thead") as HTMLElement | null;
      const footer = container.querySelector(".ant-table-footer") as HTMLElement | null;
      const headerHeight = thead ? thead.getBoundingClientRect().height : fallback.headerHeight;
      const footerHeight = footer ? footer.getBoundingClientRect().height : fallback.footerHeight;
      return { headerHeight, footerHeight };
    };

    let resizeObserver: ResizeObserver | null = null;
    let observedFooter: HTMLElement | null = null;

    // 只观察页脚: 表头高度由 size 变化 / 容器 resize 覆盖.
    // 表头宽度在列宽拖动时持续变化, 观察它会反复触发布局测量, 拖动手感会变差.
    const syncObservedFooter = () => {
      if (!resizeObserver) return;
      const footer = container.querySelector<HTMLElement>(".ant-table-footer");
      if (footer === observedFooter) return;
      if (observedFooter) resizeObserver.unobserve(observedFooter);
      if (footer) resizeObserver.observe(footer);
      observedFooter = footer;
    };

    const commit = (containerHeight: number) => {
      const { headerHeight, footerHeight } = getUsedHeights();
      // 向下取整, 避免亚像素误差把表格顶出容器
      const availableHeight = Math.max(0, Math.floor(containerHeight - headerHeight - footerHeight));
      const sectionHeight = Math.max(0, Math.floor(containerHeight - footerHeight));
      setHeights((previous) =>
        previous.availableHeight === availableHeight && previous.sectionHeight === sectionHeight
          ? previous
          : { availableHeight, sectionHeight }
      );
    };

    // 首次 mount 时同步实测, 避免首帧闪烁; 后续用 requestAnimationFrame 节流
    const calculateHeight = () => {
      syncObservedFooter();

      if (isFirstRef.current) {
        isFirstRef.current = false;
        commit(container.getBoundingClientRect().height);
        return;
      }

      if (rafRef.current) return;

      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        syncObservedFooter();
        commit(container.getBoundingClientRect().height);
      });
    };

    if ("ResizeObserver" in window) {
      resizeObserver = new ResizeObserver(() => {
        calculateHeight();
      });
    }

    calculateHeight();

    // resize 事件覆盖窗口缩放, ResizeObserver 覆盖容器/页脚尺寸变化(如侧栏折叠 / 多选切换)
    window.addEventListener("resize", calculateHeight);
    resizeObserver?.observe(container);
    syncObservedFooter();

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      window.removeEventListener("resize", calculateHeight);
      resizeObserver?.disconnect();
    };
  }, [containerRef, fallback.headerHeight, fallback.footerHeight]);

  return heights;
}

/**
 * 测量表格可用的横向宽度(用于 fixed 布局下计算 scroll.x 与填充列).
 * 取滚动容器(ant-table-content / ant-table-body)的 clientWidth, 这样纵向滚动条占掉的宽度
 * 已被排除, 不会因为多出十几像素而凭空出现横向滚动条.
 *
 * refreshKey 变化时重新查找滚动容器: antd 在是否固定表头之间切换时, 滚动节点会在
 * .ant-table-content 与 .ant-table-body 之间替换.
 */
export function useTableWidth(containerRef: React.RefObject<HTMLDivElement | null>, refreshKey?: unknown): number {
  const [width, setWidth] = useState(0);
  const rafRef = useRef(0);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const scroller = container.querySelector<HTMLElement>(".ant-table-content, .ant-table-body");
        const next = scroller ? scroller.clientWidth : container.clientWidth;
        setWidth((previous) => (Math.abs(previous - next) > 0.5 ? next : previous));
      });
    };

    // 首帧同步测量, 避免先渲染一版窄表格再抖动
    const scroller = container.querySelector<HTMLElement>(".ant-table-content, .ant-table-body");
    setWidth(scroller ? scroller.clientWidth : container.clientWidth);

    window.addEventListener("resize", measure);
    let resizeObserver: ResizeObserver | null = null;
    if ("ResizeObserver" in window) {
      resizeObserver = new ResizeObserver(measure);
      resizeObserver.observe(container);
      // 纵向滚动条出现/消失只改变滚动容器的内容宽, 容器本身尺寸不变
      if (scroller) resizeObserver.observe(scroller);
    }

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      window.removeEventListener("resize", measure);
      resizeObserver?.disconnect();
    };
  }, [containerRef, refreshKey]);

  return width;
}
