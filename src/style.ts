const STYLE_ID = "antd-dataset-table-style";

// 组件按需注入的样式: 悬停 / 拖动态需要伪类, 内联样式表达不了.
// 颜色全部基于 currentColor + 中性半透明叠加, 亮暗主题都能自适应, 不依赖 antd token 变量.
const CSS = `
/* 注意: 层级必须低于固定列的 z-index(antd 为 calc(var(--z-offset-reverse) + 2), 最右固定列 = 3).
   普通表头单元格的 z-index 是 auto 且不建层叠上下文, handle 的 z-index 直接和外层的固定列比较:
   1 < 3 时固定列能盖住它; 放大到 4 就会反过来压住固定列, 横向滚动后鼠标停在固定列上会命中
   被盖住那一列的拖动条(hover 出竖线, 且能拖动看不见的列). */
.dtable-handle{position:absolute;top:0;bottom:0;inset-inline-end:-4px;width:8px;z-index:1;cursor:col-resize;touch-action:none;display:flex;justify-content:center}
.dtable-handle::after{content:"";width:2px;height:100%;background:currentColor;opacity:0;transition:opacity .12s ease}
.dtable-header-cell:hover .dtable-handle::after{opacity:.22}
.dtable-handle:hover::after{opacity:.55}
.dtable-resizing,.dtable-resizing *{cursor:col-resize!important}
.dtable-resize-guide{position:absolute;top:0;height:100%;left:0;width:2px;margin-left:-1px;background:#1677ff;opacity:.85;pointer-events:none;z-index:60;will-change:transform}
.dtable-filler-cell{padding:0!important}
.dtable-row-selectable{cursor:pointer}
/* 操作列内容收缩到内容宽度且不折行: 组件靠它量真实宽度, 量完再回填列宽 */
.dts-action-inner{display:inline-block;white-space:nowrap;vertical-align:middle;text-align:center}
/* 空态占位行不画底边, 避免定高后表格中间悬着一条横线 */
.dts-root[data-empty="true"] tbody > tr:last-child > td{border-bottom:0}
.dts-index-cell{display:inline-grid;place-items:center;line-height:1}
.dts-index-cell>*{grid-area:1/1}
.dts-checkbox{margin:0}
.dts-index-num{transition:opacity .12s ease,visibility .12s ease}
.dts-index-check{display:inline-flex;align-items:center;justify-content:center;transition:opacity .12s ease,visibility .12s ease,transform .12s ease}
.dts-index-cell[data-select="false"] .dts-index-check{opacity:0;visibility:hidden;transform:scale(.85)}
.dts-index-cell[data-select="true"] .dts-index-num{opacity:0;visibility:hidden}
.dts-select-cell{padding:0!important}

.dts-panel{width:296px}
.dts-head{display:flex;align-items:center;justify-content:space-between;padding:0 2px 12px}
.dts-title{font-size:13px;font-weight:500}
.dts-reset{font:inherit;font-size:12px;line-height:1;padding:4px 7px;margin-right:-7px;border:0;border-radius:5px;background:none;color:inherit;opacity:.45;cursor:pointer;transition:opacity .12s,background-color .12s}
.dts-reset:hover{opacity:1;background:rgba(128,128,128,.12)}
.dts-body{max-height:396px;overflow-y:auto;margin:0 -2px;padding:0 2px}
.dts-zone{margin-bottom:12px}
.dts-zone:last-child{margin-bottom:0}
.dts-zone-head{display:flex;align-items:center;gap:6px;padding:0 2px 6px}
.dts-rail{width:2px;height:11px;border-radius:1px;background:currentColor;opacity:.3}
.dts-zone[data-fixed="true"] .dts-rail{background:#1677ff;opacity:.55}
.dts-zone-label{font-size:12px;font-weight:500;opacity:.7;letter-spacing:.2px}
.dts-zone-count{min-width:16px;height:16px;padding:0 5px;border-radius:8px;background:rgba(128,128,128,.09);font-size:11px;line-height:16px;text-align:center;opacity:.6;font-variant-numeric:tabular-nums}
.dts-drop{border-radius:8px;padding:2px;transition:background-color .14s ease,box-shadow .14s ease}
.dts-panel[data-dragging="true"] .dts-drop{background:rgba(128,128,128,.04)}
.dts-drop[data-over="true"]{background:rgba(22,119,255,.07);box-shadow:inset 0 0 0 1px rgba(22,119,255,.4)}
.dts-list{max-height:192px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.28) transparent}
.dts-list::-webkit-scrollbar{width:6px}
.dts-list::-webkit-scrollbar-thumb{background:rgba(128,128,128,.28);border-radius:3px}
.dts-list::-webkit-scrollbar-track{background:transparent}
.dts-list[data-overflow="true"][data-at-end="false"]{mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent);-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent)}
.dts-item{display:flex;align-items:center;gap:8px;height:32px;padding:0 6px 0 2px;border-radius:6px;transition:background-color .12s ease}
.dts-item:hover{background:rgba(128,128,128,.1)}
.dts-handle{display:flex;align-items:center;padding:2px;border-radius:4px;cursor:grab;touch-action:none;opacity:.22;transition:opacity .12s ease}
.dts-item:hover .dts-handle{opacity:.85}
.dts-handle:active{cursor:grabbing}
.dts-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;transition:opacity .12s ease}
.dts-item[data-hidden="true"] .dts-name{opacity:.35}
.dts-eye{display:flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:5px;background:none;color:inherit;cursor:pointer;opacity:.26;transition:opacity .12s ease,background-color .12s ease}
.dts-item:hover .dts-eye{opacity:.85}
.dts-eye:hover{opacity:1;background:rgba(128,128,128,.14)}
.dts-item[data-hidden="true"] .dts-eye{opacity:.3}
.dts-item[data-hidden="true"]:hover .dts-eye{opacity:.6}
.dts-empty{display:flex;align-items:center;height:32px;padding:0 8px 0 28px;font-size:12px;opacity:.32}
.dts-overlay{position:fixed;top:0;left:0;z-index:2000;box-sizing:border-box;display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:6px;font-size:13px;background:rgba(22,119,255,.1);box-shadow:inset 0 0 0 1px rgba(22,119,255,.45),0 4px 12px rgba(0,0,0,.08);cursor:grabbing;pointer-events:none;will-change:transform}
`;

/** 幂等注入样式表, 避免在 SSR 环境访问 document */
export function ensureTableStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
