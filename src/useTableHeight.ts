import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface UseTableHeightOptions {
  size?: "small" | "medium" | "middle" | "large";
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
 * 自动计算表格可用高度(用于 scroll.y).
 * 首次在绘制前实测 thead / footer 真实高度避免闪烁, 后续用 requestAnimationFrame 节流,
 * 实测不到时用按 size 的估算值兜底, 自定义主题或 antd 版本升级时自动适配.
 */
export function useTableHeight(containerRef: React.RefObject<HTMLDivElement | null>, options: UseTableHeightOptions = {}) {
  const { size = "middle" } = options;
  const fallback = DEFAULT_HEIGHTS[size] || DEFAULT_HEIGHTS.middle;
  const [availableHeight, setAvailableHeight] = useState<number>(0);
  const rafRef = useRef<number>(0);
  const isFirstRef = useRef(true);

  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;

    const container = containerRef.current;
    if (!container) return;

    // 取不到 DOM 高度时用估算值兜底
    const getUsedHeight = (): number => {
      const thead = container.querySelector(".ant-table-thead") as HTMLElement | null;
      const footer = container.querySelector(".ant-table-footer") as HTMLElement | null;
      const realHeader = thead ? thead.getBoundingClientRect().height : fallback.headerHeight;
      const realFooter = footer ? footer.getBoundingClientRect().height : fallback.footerHeight;
      return realHeader + realFooter;
    };

    // 首次 mount 时同步实测, 避免首帧闪烁; 后续用 requestAnimationFrame 节流
    const calculateHeight = () => {
      if (isFirstRef.current) {
        isFirstRef.current = false;
        const containerHeight = container.getBoundingClientRect().height;
        const height = containerHeight - getUsedHeight();
        setAvailableHeight(height > 0 ? height : 0);
        return;
      }

      if (rafRef.current) return;

      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0;
        const containerHeight = container.getBoundingClientRect().height;
        const height = containerHeight - getUsedHeight();
        setAvailableHeight(height > 0 ? height : 0);
      });
    };

    calculateHeight();

    // resize 事件覆盖窗口缩放, ResizeObserver 覆盖容器尺寸变化(如侧栏折叠)
    window.addEventListener("resize", calculateHeight);

    let resizeObserver: ResizeObserver | null = null;
    if ("ResizeObserver" in window) {
      resizeObserver = new ResizeObserver(() => {
        calculateHeight();
      });
      resizeObserver.observe(container);
    }

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      window.removeEventListener("resize", calculateHeight);
      resizeObserver?.disconnect();
    };
  }, [containerRef, fallback.headerHeight, fallback.footerHeight]);

  return availableHeight;
}
