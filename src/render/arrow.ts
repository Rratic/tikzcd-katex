import type { ArrowGeometry } from "../geometry/arrow";
import { Point, polar } from "../geometry/point";
import type { ArrowEndStyle, ArrowStyle } from "../model/arrow";
import type { DiagramMetrics } from "../layout/metrics";
import { Path } from "./path";

const SVG = "http://www.w3.org/2000/svg";

/**
 * 生成一个端点的路径，并计算其占用的轴向长度
 *
 * @param style 端点样式
 * @param endpoint 裁剪后的端点
 * @param angle 从箭身指向端点外侧的角度（弧度）
 * @param metrics 与端点使用相同单位的图表度量
 * @param hookSide 钩相对于端点局部坐标的朝向
 */
function endPath(style: ArrowEndStyle, endpoint: Point, angle: number, metrics: DiagramMetrics, hookSide: number) {
  const w = metrics.lineWidth;
  const innerLength = 5.2 * w, halfSpan = 6 * w;
  const path = new Path();
  let shorten = 0, length = 0;

  /** 以笔画中心的顶点绘制 Computer Modern 箭尖轮廓 */
  const chevron = (vertex: Point, direction: number) => {
    const at = (x: number, y: number) => vertex.add(new Point(x, y).rotate(direction));
    path.move_to(at(-innerLength, halfSpan))
      .curve_to(at(-0.81731 * innerLength, 0.4 * halfSpan), at(-0.41019 * innerLength, 0.11666666 * halfSpan), vertex)
      .curve_to(at(-0.41019 * innerLength, -0.11666666 * halfSpan), at(-0.81731 * innerLength, -0.4 * halfSpan), at(-innerLength, -halfSpan));
  };

  switch (style) {
    case "none": break;
    case "normal":
    case "twohead": {
      const spacing = 3.6 * w;
      const count = style === "twohead" ? 2 : 1;
      for (let index = 0; index < count; index++) {
        chevron(endpoint.sub(polar(w / 2 + index * spacing, angle)), angle);
      }
      shorten = w;
      length = 6.2 * w + (count - 1) * spacing;
      break;
    }
    case "larger": {
      const halfSeparation = 0.225 * metrics.xHeight;
      const at = (x: number, y: number) => endpoint.add(
        new Point(x * halfSeparation - w / 2, y * halfSeparation).rotate(angle),
      );
      path.move_to(at(-3.4, 2.65))
        .curve_to(at(-2.75, 1.25), at(-1, 0.05), at(0, 0))
        .curve_to(at(-1, -0.05), at(-2.75, -1.25), at(-3.4, -2.65));
      shorten = 2.06 * halfSeparation + w / 2;
      length = 3.42 * halfSeparation;
      break;
    }
    case "tail": {
      chevron(endpoint.sub(polar(innerLength + w / 2, angle)), angle + Math.PI);
      shorten = innerLength;
      length = 6.2 * w;
      break;
    }
    case "bar": {
      const centre = endpoint.sub(polar(w / 2, angle));
      path.move_to(centre.add(new Point(0, -4.1 * w).rotate(angle)))
        .line_by(new Point(0, 8.2 * w).rotate(angle));
      shorten = 0.75 * w;
      length = w;
      break;
    }
    case "hook": {
      const rx = 3.1 * w, ry = 2.45 * w;
      const join = endpoint.sub(polar(3.6 * w, angle));
      path.move_to(join.add(new Point(0, hookSide * 2 * ry).rotate(angle))).arc_by(
        new Point(rx, ry), angle * 180 / Math.PI,
        false, hookSide < 0, new Point(0, -hookSide * 2 * ry).rotate(angle),
      );
      shorten = 3.6 * w;
      length = 4.1 * w;
      break;
    }
  }
  return { path: path.toString(), shorten, length };
}

/**
 * 根据几何信息和样式创建箭身及两端点
 *
 * @param document SVG 所属文档
 * @param geometry 已裁剪到节点边界的箭头几何
 * @param style 箭身和端点样式
 * @param metrics 与几何使用相同单位的图表度量
 * @param id 此箭头的唯一标识，用于双线箭身的透明遮罩
 */
export function drawArrow(document: Document, geometry: ArrowGeometry, style: ArrowStyle, metrics: DiagramMetrics, id: string): SVGGElement {
  const { start, curve, length } = geometry;
  // TikZ 的 every loop 默认在终点额外缩短 1pt；标签仍使用未缩短的完整路径
  const tipLength = Math.max(0, length - (style.loop ? metrics.pt : 0));
  const tipParameter = style.loop ? curve.t_after_length(tipLength) : 1;
  const tip = style.loop ? curve.point(tipParameter) : geometry.tip;
  const tail = endPath(style.tail, start, curve.tangent(0).angle() + Math.PI, metrics, 1);
  const head = endPath(style.head, tip, curve.tangent(tipParameter).angle(), metrics, -1);
  if (tipLength < tail.length + head.length) {
    throw new RangeError("tikzcd arrow endpoints are too close");
  }

  const segment = curve.segment(curve.t_after_length(tail.shorten), curve.t_after_length(tipLength - head.shorten));
  const body = new Path().move_to(segment[0]);
  if (segment.length === 2) body.line_by(segment[1].sub(segment[0]));
  else body.curve_to(segment[1], segment[2], segment[3]);
  const group = document.createElementNS(SVG, "g");
  group.setAttribute("stroke-width", String(metrics.lineWidth));
  // 先用背景色覆盖交叉处
  if (style.crossingOver) {
    const crossingSegment = curve.segment(0, tipParameter);
    const crossingPath = new Path().move_to(crossingSegment[0]);
    if (crossingSegment.length === 2) crossingPath.line_by(crossingSegment[1].sub(crossingSegment[0]));
    else crossingPath.curve_to(crossingSegment[1], crossingSegment[2], crossingSegment[3]);
    const crossing = document.createElementNS(SVG, "path");
    crossing.setAttribute("d", crossingPath.toString());
    crossing.setAttribute("stroke-width", String(1.5 * metrics.xHeight));
    crossing.style.cssText = "fill:none;stroke:white;stroke-linecap:butt;stroke-linejoin:round";
    group.appendChild(crossing);
  }
  for (const [part, data] of [["body", body.toString()], ["tail", tail.path], ["head", head.path]] as const) {
    if (!data) continue;
    const path = document.createElementNS(SVG, "path");
    // KaTeX CSS 默认设置 .katex svg path { stroke: none }
    path.style.cssText = "fill:none;stroke:currentColor;stroke-linecap:" + (part === "body" ? "butt" : "round") + ";stroke-linejoin:round";
    path.setAttribute("d", data);
    if (part === "body" && style.body === "double") {
      // 使用描边加透明遮罩保持两线等宽
      const separation = 0.45 * metrics.xHeight;
      path.setAttribute("stroke-width", String(separation + metrics.lineWidth));
      if (separation > metrics.lineWidth) {
        const mask = document.createElementNS(SVG, "mask");
        mask.id = id + "-body";
        mask.setAttribute("maskUnits", "userSpaceOnUse");
        const margin = separation + metrics.lineWidth;
        const x = Math.min(...segment.map(point => point.x)) - margin;
        const y = Math.min(...segment.map(point => point.y)) - margin;
        const width = Math.max(...segment.map(point => point.x)) - x + margin;
        const height = Math.max(...segment.map(point => point.y)) - y + margin;
        for (const [name, value] of Object.entries({ x, y, width, height })) mask.setAttribute(name, String(value));
        const background = document.createElementNS(SVG, "rect");
        for (const [name, value] of Object.entries({ x, y, width, height })) background.setAttribute(name, String(value));
        background.style.fill = "white";
        const gap = document.createElementNS(SVG, "path");
        gap.setAttribute("d", data);
        gap.style.cssText = "fill:none;stroke:black;stroke-linecap:butt;stroke-width:" + (separation - metrics.lineWidth);
        mask.append(background, gap);
        const defs = document.createElementNS(SVG, "defs");
        defs.appendChild(mask);
        group.appendChild(defs);
        path.setAttribute("mask", "url(#" + mask.id + ")");
      }
    }
    if (part === "body" && style.dash === "dashed") {
      path.setAttribute("stroke-dasharray", 7 * metrics.lineWidth + " " + 4 * metrics.lineWidth);
    } else if (part === "body" && style.dash === "dotted") {
      path.setAttribute("stroke-dasharray", metrics.lineWidth + " " + 2 * metrics.pt);
    }
    group.appendChild(path);
  }
  return group;
}
