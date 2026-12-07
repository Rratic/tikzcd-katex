import type { DiagramArrow } from "./arrow";
import type { CellAddress } from "./address";
import type { NamedOption } from "../parser/options";

export type DiagramSpacingKey = "row sep" | "column sep" | "sep";

/** 图表的样式，单位 em */
export interface DiagramStyle {
  rowSep: number;
  columnSep: number;
}

export const rowSizes = new Map([
  ["tiny", 0.45], ["small", 0.9], ["scriptsize", 1.35],
  ["normal", 1.8], ["large", 2.7], ["huge", 3.6],
]);

export const columnSizes = new Map([
  ["tiny", 0.6], ["small", 1.2], ["scriptsize", 1.8],
  ["normal", 2.4], ["large", 3.6], ["huge", 4.8],
]);

/** 为每个图表取得独立的默认间距快照 */
export function createDiagramStyle(): DiagramStyle {
  return { rowSep: rowSizes.get("normal")!, columnSep: columnSizes.get("normal")! };
}

/** 将已解析的命名选项应用到图表样式 */
export function applyDiagramOption(style: DiagramStyle, option: NamedOption): boolean {
  if (option.value === undefined) return false;
  const row = rowSizes.get(option.value), column = columnSizes.get(option.value);
  switch (option.key) {
    case "row sep":
      if (row === undefined) return false;
      style.rowSep = row;
      return true;
    case "column sep":
      if (column === undefined) return false;
      style.columnSep = column;
      return true;
    case "sep":
      if (row === undefined || column === undefined) return false;
      style.rowSep = row;
      style.columnSep = column;
      return true;
    default: return false;
  }
}

/** 图表单元格 */
export interface DiagramCell<Formula> extends CellAddress {
  content: Formula;
}

/** 图表 */
export interface Diagram<Formula> {
  kind: "tikzcd";
  width: number; // 列数
  height: number; // 行数
  cells: DiagramCell<Formula>[][];
  arrows: DiagramArrow[];
  style: DiagramStyle;
}
