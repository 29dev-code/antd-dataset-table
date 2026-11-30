const STYLE_ID = "antd-dataset-table-style";

// 组件按需注入的样式: 悬停 / 拖动态需要伪类, 内联样式表达不了.
// 颜色全部基于 currentColor, 亮暗主题都能自适应, 不依赖 antd 的 token 变量.
const CSS = `
.dtable-handle{position:absolute;top:0;bottom:0;inset-inline-end:-4px;width:8px;z-index:4;cursor:col-resize;touch-action:none;display:flex;justify-content:center}
.dtable-handle::after{content:"";width:2px;height:100%;background:currentColor;opacity:0;transition:opacity .12s ease}
.ant-table-thead th:hover .dtable-handle::after{opacity:.22}
.dtable-handle:hover::after{opacity:.55}
.dtable-resizing,.dtable-resizing *{cursor:col-resize!important}
.dtable-resize-guide{position:absolute;top:0;height:100%;left:0;width:2px;margin-left:-1px;background:#1677ff;opacity:.85;pointer-events:none;z-index:60;will-change:transform}
.dtable-filler-cell{padding:0!important}
.dtable-row-selectable{cursor:pointer}
.dtable-setting-item{border-radius:6px;transition:background-color .12s ease}
.dtable-setting-item:hover{background:rgba(0,0,0,.035);background:color-mix(in srgb,currentColor 7%,transparent)}
.dtable-setting-zone{transition:border-color .12s ease,background-color .12s ease}
.dtable-setting-zone[data-over="true"]{border-color:#1677ff!important;background:rgba(22,119,255,.06)}
.dtable-setting-handle{cursor:grab;touch-action:none;opacity:.45;transition:opacity .12s ease}
.dtable-setting-item:hover .dtable-setting-handle{opacity:.85}
.dtable-setting-handle:active{cursor:grabbing}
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
