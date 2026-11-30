import React from "react";

export interface ResizeHandleInfo {
  /** 该表头对应列的 key, 由 onHeaderCell 注入 */
  resizeKey?: string;
  /** 是否渲染拖动条 */
  resizable?: boolean;
  onResizeStart?: (event: React.PointerEvent<HTMLElement>, columnKey: string) => void;
  onResizeReset?: (event: React.MouseEvent<HTMLElement>, columnKey: string) => void;
}

export type ResizableHeaderCellProps = React.ThHTMLAttributes<HTMLTableCellElement> & ResizeHandleInfo;

const stopPropagation = (event: React.SyntheticEvent) => {
  // 拖动条覆盖在表头右侧, 必须阻断冒泡, 否则点击会触发排序 / 过滤
  event.stopPropagation();
};

/**
 * 自定义表头单元格.
 * 注意: rc-table 通过 style 传入固定列的 insetInlineStart/End 以及 --z-offset 变量,
 * 必须原样落到 <th> 上, 否则固定列定位与层级会失效.
 */
const ResizableHeaderCell = (props: ResizableHeaderCellProps) => {
  const { children, resizable, resizeKey, onResizeStart, onResizeReset, className, ...restProps } = props;
  const mergedClassName = className ? `dtable-header-cell ${className}` : "dtable-header-cell";

  return (
    <th {...restProps} className={mergedClassName}>
      {children}
      {resizable && resizeKey ? (
        <span
          aria-hidden="true"
          className="dtable-handle"
          onPointerDown={(event) => onResizeStart?.(event, resizeKey)}
          onDoubleClick={(event) => onResizeReset?.(event, resizeKey)}
          onPointerUp={stopPropagation}
          onMouseDown={stopPropagation}
          onClick={stopPropagation}
        />
      ) : null}
    </th>
  );
};

export default ResizableHeaderCell;
