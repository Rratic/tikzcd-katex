import type { ArrowGeometry, CellBox } from "../geometry/arrow";
import { EPSILON } from "../geometry/curve";
import type { LabelStyle } from "../model/arrow";
import type { DiagramMetrics } from "../layout/metrics";
import { setStyle } from "./dom";

const SVG = "http://www.w3.org/2000/svg";

/** 标签 DOM 及其解析后的样式 */
interface MountedLabel {
  element: HTMLElement;
  style: LabelStyle;
}

interface LabelMaskViewport {
  id: string;
  width: number;
  height: number;
}

interface LabelRenderResult {
  mask?: SVGMaskElement;
  bounds: CellBox[];
  placements: { element: HTMLElement; x: number; y: number }[];
}

/** 自环折返点的切线可能为零，此时沿用出发方向定位标签 */
function labelTangent(geometry: ArrowGeometry, pos: number) {
  const tangent = geometry.curve.tangent(pos);
  return tangent.length() > EPSILON ? tangent : geometry.curve.tangent(0);
}

/**
 * 按 TikZ 的侧边或角点锚定标签，并保持旋转后的文字正立
 *
 * @param label 已构建公式的标签元素
 * @param geometry 箭头的裁剪后几何
 * @param labelStyle 标签的位置和朝向设置
 * @param padding 标签内容与锚点之间的留白
 */
function positionLabel(label: HTMLElement, geometry: ArrowGeometry, labelStyle: LabelStyle, padding: number): { box: CellBox; bounds: CellBox; angle: number; x: number; y: number } {
  const pos = labelStyle.pos;
  const tangent = labelTangent(geometry, pos);
  const norm = tangent.norm();
  const side = labelStyle.alignment === "center" ? 0 : labelStyle.alignment === "swap" ? -1 : 1;

  // 获取标签渲染结果的大小
  const style = label.ownerDocument.defaultView!.getComputedStyle(label);
  const width = parseFloat(style.width), height = parseFloat(style.height);
  const distance = (labelStyle.sloped ? height : Math.abs(norm.x) * width + Math.abs(norm.y) * height) / 2 + padding;

  // 计算标签中心位置
  const position = geometry.curve.point(pos).add(norm.mul(side * distance));

  const x = position.x - width / 2;
  const y = position.y - height / 2;

  const angle = labelStyle.sloped ? tangent.proper_angle() : 0;
  if (labelStyle.sloped) setStyle(label, "transform", "rotate(" + angle + "rad)");
  setStyle(label, "visibility", "visible");
  const boundsWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height;
  const boundsHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height;
  return {
    box: { x, y, width, height },
    bounds: {
      x: position.x - boundsWidth / 2,
      y: position.y - boundsHeight / 2,
      width: boundsWidth,
      height: boundsHeight,
    },
    angle,
    x,
    y,
  };
}

/**
 * 定位一个箭头的所有标签，并生成它们共用的箭线遮罩
 *
 * @param document 标签和 SVG 所属文档
 * @param labels 已构建的标签及其样式
 * @param geometry 箭头的裁剪后几何
 * @param metrics 与几何使用相同单位的图表度量
 * @param viewport 遮罩的标识及覆盖范围
 */
export function renderLabels(document: Document, labels: readonly MountedLabel[], geometry: ArrowGeometry, metrics: DiagramMetrics, viewport: LabelMaskViewport): LabelRenderResult {
  const padding = 0.5 * metrics.xHeight;
  const margin = metrics.xHeight * 2;
  const masked: { box: CellBox; angle: number }[] = [];
  const bounds: CellBox[] = [];
  const placements: LabelRenderResult["placements"] = [];
  for (const { element, style } of labels) {
    const positioned = positionLabel(element, geometry, style, padding + metrics.lineWidth / 2);
    bounds.push(positioned.bounds);
    placements.push({ element, x: positioned.x, y: positioned.y });
    setStyle(element, "visibility", "visible");
    if (style.mask) masked.push({ box: positioned.box, angle: positioned.angle });
  }
  if (!masked.length) return { bounds, placements };

  // 只裁剪此箭头，避免依赖页面背景色或遮住交叉的其他箭头
  const mask = document.createElementNS(SVG, "mask");
  mask.id = viewport.id;
  mask.setAttribute("stroke", "none");
  mask.setAttribute("maskUnits", "userSpaceOnUse");

  // 控制点的包围盒覆盖整条曲线，避免向图式外弯曲的箭线被遮罩截断
  const points = geometry.curve.segment(0, 1);
  const x = Math.min(0, ...points.map(point => point.x)) - margin;
  const y = Math.min(0, ...points.map(point => point.y)) - margin;
  const width = Math.max(viewport.width, ...points.map(point => point.x)) - x + margin;
  const height = Math.max(viewport.height, ...points.map(point => point.y)) - y + margin;
  for (const [name, value] of Object.entries({ x, y, width, height })) mask.setAttribute(name, String(value));
  const background = document.createElementNS(SVG, "rect");
  for (const [name, value] of Object.entries({ x, y, width, height })) background.setAttribute(name, String(value));
  background.style.fill = "white";
  mask.appendChild(background);
  // 同一箭头的所有遮挡区域共享一个 mask，避免后一个标签覆盖前一个
  for (const { box, angle } of masked) {
    const rect = document.createElementNS(SVG, "rect");
    rect.setAttribute("x", String(box.x - padding));
    rect.setAttribute("y", String(box.y - padding));
    rect.setAttribute("width", String(box.width + 2 * padding));
    rect.setAttribute("height", String(box.height + 2 * padding));
    if (angle) {
      rect.setAttribute("transform", "rotate(" + angle * 180 / Math.PI + " " + (box.x + box.width / 2) + " " + (box.y + box.height / 2) + ")");
    }
    rect.style.fill = "black";
    mask.appendChild(rect);
  }
  return { mask, bounds, placements };
}
