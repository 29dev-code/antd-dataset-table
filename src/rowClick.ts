import React from "react";

// 默认忽略列表: 行内任何可交互元素都不应触发行勾选
const DEFAULT_IGNORE_SELECTOR = [
  "a",
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "[role='button']",
  "[contenteditable='true']",
  "[data-row-select-ignore]",
  ".ant-btn",
  ".ant-checkbox-wrapper",
  ".ant-table-row-expand-icon",
  ".ant-table-row-expand-icon-cell",
  ".ant-table-selection-column",
].join(",");

/**
 * 判断这次点击是否应该被忽略(不触发行勾选).
 * 依次拦截: 业务侧主动 preventDefault / 双击 / 交互元素 / 行内文本选区.
 */
export function shouldIgnoreRowClick(
  event: React.MouseEvent<HTMLElement>,
  options: { extraSelector?: string; rowElement?: Element | null } = {}
): boolean {
  if (event.defaultPrevented) return true;
  // 双击(常见于双击进入编辑)不该切换勾选
  if (event.detail > 1) return true;

  const target = event.target as HTMLElement | null;
  if (!target || typeof target.closest !== "function") return true;

  const selector = options.extraSelector ? `${DEFAULT_IGNORE_SELECTOR},${options.extraSelector}` : DEFAULT_IGNORE_SELECTOR;
  if (target.closest(selector)) return true;

  // 用户在行内拖选文本准备复制时, 不切换勾选
  const selection = typeof window === "undefined" ? null : window.getSelection();
  if (selection && !selection.isCollapsed && selection.toString().length > 0) {
    const anchorNode = selection.anchorNode;
    if (!options.rowElement || (anchorNode && options.rowElement.contains(anchorNode))) return true;
  }

  return false;
}
