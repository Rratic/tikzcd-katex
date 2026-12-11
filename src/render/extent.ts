import type { ArrowStyle } from "../model/arrow";
import type { CellBox } from "../geometry/arrow";
import type { GridSettings } from "../layout/grid";
import { setStyle } from "./dom";

/** 静态单元格布局数据，用于恢复图式的基础尺寸 */
export interface DiagramLayoutExtent {
  width: number;
  total: number;
  depth: number;
}

/** 用于挂载范围计算的图式 DOM 元素 */
export interface DiagramExtentElements {
  root: HTMLElement;
  grid: HTMLElement;
  baseline: HTMLElement;
  svg?: SVGSVGElement;
}

/** 会影响实际绘制范围的箭头 SVG 组 */
export interface ExtentArrow {
  group: SVGGElement;
  style: ArrowStyle;
}

/** SVG 用户坐标中的矩形边界 */
export interface DiagramBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function em(value: number): string {
  return Number(value.toFixed(6)) + "em";
}

function px(value: number): string {
  return Number(value.toFixed(6)) + "px";
}

/** 按原始网格恢复盒子尺寸和基线位置 */
export function resetDiagramExtent(elements: DiagramExtentElements, layout: DiagramLayoutExtent): void {
  const { root, grid, baseline } = elements;
  setStyle(grid, "left", "0em");
  setStyle(grid, "top", "0em");
  setStyle(grid, "width", em(layout.width));
  setStyle(baseline, "height", em(layout.total));
  setStyle(root, "height", em(layout.total));
  setStyle(root, "verticalAlign", em(-layout.depth));
}

function strokePadding(style: ArrowStyle, metrics: GridSettings, pxPerEm: number): number {
  const lineWidth = metrics.lineWidth * pxPerEm;
  const xHeight = metrics.xHeight * pxPerEm;
  let width = lineWidth;
  if (style.body === "double") width = Math.max(width, 0.45 * xHeight + lineWidth);
  if (style.crossingOver) width = Math.max(width, 1.5 * xHeight);
  return width / 2;
}

function include(bounds: DiagramBounds, box: CellBox, padding = 0): void {
  bounds.minX = Math.min(bounds.minX, box.x - padding);
  bounds.minY = Math.min(bounds.minY, box.y - padding);
  bounds.maxX = Math.max(bounds.maxX, box.x + box.width + padding);
  bounds.maxY = Math.max(bounds.maxY, box.y + box.height + padding);
}

/** 测量箭头和标签，并把它们的外伸尺寸纳入图式盒子 */
export function applyDiagramExtent(
  elements: DiagramExtentElements,
  layout: DiagramLayoutExtent,
  settings: GridSettings,
  pxPerEm: number,
  arrows: readonly ExtentArrow[],
  labelBounds: readonly CellBox[],
  labelPlacements: readonly { element: HTMLElement; x: number; y: number }[],
): DiagramBounds {
  const { root, grid, baseline, svg } = elements;
  const width = layout.width * pxPerEm;
  const height = layout.total * pxPerEm;
  const bounds: DiagramBounds = { minX: 0, minY: 0, maxX: width, maxY: height };

  for (const arrow of arrows) {
    const box = arrow.group.getBBox();
    include(bounds, box, strokePadding(arrow.style, settings, pxPerEm));
  }
  for (const box of labelBounds) include(bounds, box);

  const safety = 0.5;
  const left = bounds.minX < 0 ? -bounds.minX + safety : 0;
  const top = bounds.minY < 0 ? -bounds.minY + safety : 0;
  const right = bounds.maxX > width ? bounds.maxX - width + safety : 0;
  const bottom = bounds.maxY > height ? bounds.maxY - height + safety : 0;

  setStyle(grid, "left", em(left / pxPerEm));
  setStyle(grid, "top", em(top / pxPerEm));
  setStyle(grid, "width", em(layout.width + (left + right) / pxPerEm));
  setStyle(baseline, "height", em(layout.total + (top + bottom) / pxPerEm));
  setStyle(root, "height", em(layout.total + (top + bottom) / pxPerEm));
  setStyle(root, "verticalAlign", em(-(layout.depth + bottom / pxPerEm)));

  for (const { element, x, y } of labelPlacements) {
    setStyle(element, "left", px(x + left));
    setStyle(element, "top", px(y + top));
  }
  svg?.setAttribute("viewBox", [-left, -top, width + left + right, height + top + bottom].join(" "));
  return bounds;
}
