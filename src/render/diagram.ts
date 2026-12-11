import { layoutArrow, shiftArrow } from "../geometry/arrow";
import type { CellNode } from "../geometry/arrow";
import { drawArrow } from "./arrow";
import { setStyle } from "./dom";
import { renderLabels } from "./label";
import { from_key, to_key } from "../model/address";
import type { ArrowOptions, DiagramArrow, LabelStyle } from "../model/arrow";
import { layoutGrid } from "../layout/grid";
import type { CellMetrics, GridSettings } from "../layout/grid";
import { scaleMetrics } from "../layout/metrics";

const ROOT = "[data-tikzcd]";
const SVG = "http://www.w3.org/2000/svg";
let nextDiagramId = 0;

type MountedArrow = Pick<DiagramArrow, "source" | "target">
  & Pick<ArrowOptions, "style" | "phantom">
  & { labels: LabelStyle[] };

interface MountedDiagram {
  id: number;
  root: HTMLElement;
  cells: HTMLElement[];
  arrows: MountedArrow[];
  labels: Map<string, HTMLElement>;
  svg?: SVGSVGElement;
  grid: HTMLElement;
  baseline: HTMLElement;
  metrics: { cells: CellMetrics[][]; settings: GridSettings };
  depth: number;
  error?: string;
}

/** 查找给定节点自身及其后代中图表的根节点 */
function rootsIn(node: Node): HTMLElement[] {
  const roots: HTMLElement[] = [];
  if (node.nodeType === 1 && (node as Element).matches(ROOT)) roots.push(node as HTMLElement);
  if ("querySelectorAll" in node) {
    roots.push(...(node as ParentNode).querySelectorAll<HTMLElement>(ROOT));
  }
  return roots;
}

function unit(value: number): string {
  return Number(value.toFixed(6)) + "em";
}

function unitPx(value: number): string {
  return Number(value.toFixed(6)) + "px";
}

/** 按原始矩阵布局重置图式尺寸 */
function resetExtent(diagram: MountedDiagram, layout: ReturnType<typeof layoutGrid>): void {
  const { root, grid, baseline } = diagram;
  setStyle(grid, "left", "0em");
  setStyle(grid, "top", "0em");
  setStyle(grid, "width", unit(layout.width));
  setStyle(baseline, "height", unit(layout.total));
  setStyle(root, "height", unit(layout.total));
  setStyle(root, "verticalAlign", unit(-layout.depth));
}

function strokePadding(style: ArrowOptions["style"], metrics: ReturnType<typeof scaleMetrics>): number {
  let width = metrics.lineWidth;
  if (style.body === "double") width = Math.max(width, 0.45 * metrics.xHeight + metrics.lineWidth);
  if (style.crossingOver) width = Math.max(width, 1.5 * metrics.xHeight);
  return width / 2;
}

/** 将测得的箭头和标签外框计入图式的文档流尺寸 */
function expandExtent(
  diagram: MountedDiagram,
  layout: ReturnType<typeof layoutGrid>,
  em: number,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): void {
  const { root, grid, baseline, svg, labels } = diagram;
  const width = layout.width * em, height = layout.total * em;
  const safety = 0.5;
  const left = bounds.minX < 0 ? -bounds.minX + safety : 0;
  const top = bounds.minY < 0 ? -bounds.minY + safety : 0;
  const right = bounds.maxX > width ? bounds.maxX - width + safety : 0;
  const bottom = bounds.maxY > height ? bounds.maxY - height + safety : 0;

  setStyle(grid, "left", unit(left / em));
  setStyle(grid, "top", unit(top / em));
  setStyle(grid, "width", unit(layout.width + (left + right) / em));
  setStyle(baseline, "height", unit(layout.total + (top + bottom) / em));
  setStyle(root, "height", unit(layout.total + (top + bottom) / em));
  setStyle(root, "verticalAlign", unit(-(layout.depth + bottom / em)));

  // 单元格相对 grid 整体平移；绝对定位的标签需单独平移
  for (const label of labels.values()) {
    const x = parseFloat(label.style.left), y = parseFloat(label.style.top);
    setStyle(label, "left", unitPx(x + left));
    setStyle(label, "top", unitPx(y + top));
  }
  svg?.setAttribute("viewBox", [
    -left, -top, width + left + right, height + top + bottom,
  ].join(" "));
}

/** 应用布局 */
function renderDiagram(diagram: MountedDiagram): void {
  const { root, cells, arrows, labels, svg, metrics } = diagram;
  const document = root.ownerDocument;
  const window = document.defaultView!;
  if (!root.getClientRects().length || !root.getBoundingClientRect().height) return;
  const em = parseFloat(window.getComputedStyle(root).fontSize);
  for (const cell of cells) {
    const { row, column } = from_key(cell.dataset.tikzcdCell!)!;
    metrics.cells[row]![column]!.width = parseFloat(window.getComputedStyle(cell).width) / em;
  }
  const layout = layoutGrid(metrics.cells, metrics.settings);
  resetExtent(diagram, layout);
  for (const cell of cells) {
    const { row, column } = from_key(cell.dataset.tikzcdCell!)!;
    const box = layout.cells[row]![column]!;
    setStyle(cell, "left", unit(box.x));
    setStyle(cell, "top", unit(box.y));
  }
  if (!svg) return;
  const width = layout.width * em, height = layout.total * em;
  if (!width || !height) {
    svg.style.display = "none";
    for (const label of labels.values()) setStyle(label, "visibility", "hidden");
    return;
  }
  const drawingMetrics = scaleMetrics(metrics.settings, em);
  const boxes = new Map<string, CellNode>();
  for (const cell of cells) {
    const { row, column } = from_key(cell.dataset.tikzcdCell!)!;
    const box = layout.cells[row]![column]!;
    // 与单元格共用布局坐标，避免 DOM 像素取整使箭头倾斜
    boxes.set(cell.dataset.tikzcdCell!, {
      x: box.x * em,
      y: box.y * em,
      width: box.width * em,
      height: (box.height + box.depth) * em,
      baseline: box.baseline * em,
    });
  }
  try {
    const defs = document.createElementNS(SVG, "defs");
    const labelBounds: { x: number; y: number; width: number; height: number }[] = [];
    const paths = arrows.flatMap((arrow, index) => {
      const path = layoutArrow(boxes.get(to_key(arrow.source))!, boxes.get(to_key(arrow.target))!, drawingMetrics, arrow.style.bends, arrow.style.loop);
      const geometry = shiftArrow(path, arrow.style.shift * 0.56 * drawingMetrics.xHeight);
      const arrowLabels = arrow.labels.flatMap((style, labelIndex) => {
        const element = labels.get(index + ":" + labelIndex);
        return element ? [{ element, style }] : [];
      });
      const renderedLabels = renderLabels(document, arrowLabels, geometry, drawingMetrics, {
        id: "tikzcd-label-" + diagram.id + "-" + index, width, height,
      });
      labelBounds.push(...renderedLabels.bounds);
      if (arrow.phantom) return [];
      const group = drawArrow(document, geometry, arrow.style, drawingMetrics, "tikzcd-arrow-" + diagram.id + "-" + index);
      if (renderedLabels.mask) {
        defs.appendChild(renderedLabels.mask);
        group.setAttribute("mask", "url(#" + renderedLabels.mask.id + ")");
      }
      return [{ group, padding: strokePadding(arrow.style, drawingMetrics) }];
    });
    svg.style.display = "block";
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.replaceChildren(...(defs.childNodes.length ? [defs] : []), ...paths.map(path => path.group));

    const bounds = { minX: 0, minY: 0, maxX: width, maxY: height };
    for (const { group, padding } of paths) {
      const box = group.getBBox();
      bounds.minX = Math.min(bounds.minX, box.x - padding);
      bounds.minY = Math.min(bounds.minY, box.y - padding);
      bounds.maxX = Math.max(bounds.maxX, box.x + box.width + padding);
      bounds.maxY = Math.max(bounds.maxY, box.y + box.height + padding);
    }
    for (const box of labelBounds) {
      bounds.minX = Math.min(bounds.minX, box.x);
      bounds.minY = Math.min(bounds.minY, box.y);
      bounds.maxX = Math.max(bounds.maxX, box.x + box.width);
      bounds.maxY = Math.max(bounds.maxY, box.y + box.height);
    }
    expandExtent(diagram, layout, em, bounds);
    delete diagram.error;
  } catch (error) {
    svg.style.display = "none";
    resetExtent(diagram, layout);
    for (const label of labels.values()) setStyle(label, "visibility", "hidden");
    const message = error instanceof Error ? error.message : String(error);
    if (diagram.error !== message) {
      diagram.error = message;
      root.dispatchEvent(new window.CustomEvent("tikzcd:layout-error", {
        bubbles: true, detail: { message },
      }));
    }
  }
}

/**
 * 为一个文档创建公用管理器
 *
 * @param document 渲染容器所在浏览器文档
 * @returns 扫描并加载图表的函数
 */
function createManager(document: Document) {
  const window = document.defaultView!;
  const mounted = new Map<HTMLElement, MountedDiagram>();
  let timer: number | undefined;

  /** 更新已加载图表 */
  const schedule = () => {
    if (timer !== undefined || !mounted.size) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      // 先布置内层，再测量外层的单元格宽度
      for (const diagram of [...mounted.values()].sort((a, b) => b.depth - a.depth)) renderDiagram(diagram);
    }, 0);
  };
  const resize = new window.ResizeObserver(schedule);

  /** 释放资源 */
  const cleanup = () => {
    for (const [root, diagram] of mounted) {
      if (root.isConnected && root.ownerDocument === document) continue;
      resize.unobserve(root);
      for (const cell of diagram.cells) resize.unobserve(cell);
      for (const label of diagram.labels.values()) resize.unobserve(label);
      diagram.svg?.remove();
      mounted.delete(root);
    }
    if (!mounted.size && timer !== undefined) {
      window.clearTimeout(timer);
      timer = undefined;
    }
  };

  /** 扫描子树并加载未管理的图表 */
  const scan = (node: Node) => {
    cleanup();
    const added: MountedDiagram[] = [];
    for (const root of rootsIn(node)) {
      if (!root.isConnected || mounted.has(root)) continue;
      const cells = [...root.querySelectorAll<HTMLElement>("[data-tikzcd-cell]")]
        .filter(cell => cell.closest(ROOT) === root);
      const arrows = JSON.parse(root.dataset.tikzcd!) as MountedArrow[];
      const labels = new Map([...root.querySelectorAll<HTMLElement>("[data-tikzcd-label]")]
        .filter(label => label.closest(ROOT) === root)
        .map(label => [label.dataset.tikzcdLabel!, label] as const));
      let svg: SVGSVGElement | undefined;
      if (arrows.length) {
        svg = document.createElementNS(SVG, "svg");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("preserveAspectRatio", "none");
        svg.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none";
        root.appendChild(svg);
      }
      let depth = 0;
      for (let parent = root.parentElement?.closest(ROOT); parent; parent = parent.parentElement?.closest(ROOT)) depth++;
      const diagram: MountedDiagram = {
        id: nextDiagramId++,
        root, cells, svg, arrows, labels, depth,
        grid: root.firstElementChild as HTMLElement,
        baseline: root.children[1] as HTMLElement,
        metrics: JSON.parse(root.dataset.tikzcdLayout!),
      };
      mounted.set(root, diagram);
      added.push(diagram);
      resize.observe(root);
      for (const cell of cells) resize.observe(cell);
      for (const label of labels.values()) resize.observe(label);
    }
    for (const diagram of added.sort((a, b) => b.depth - a.depth)) renderDiagram(diagram);
  };

  // 变化检测
  new window.MutationObserver(records => {
    cleanup();
    for (const record of records) {
      if (record.type === "attributes") {
        // SVG 自身的更新不触发更新
        if ((record.target as Element).namespaceURI !== SVG) schedule();
      } else {
        for (const node of record.addedNodes) scan(node);
      }
    }
  }).observe(document, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ["style", "class", "hidden"],
  });

  document.fonts.ready.then(schedule);
  document.fonts.addEventListener("loadingdone", schedule);
  window.addEventListener("resize", schedule);

  return scan;
}

const managers = new WeakMap<Document, ReturnType<typeof createManager>>();

/**
 * 渲染入口
 *
 * @param base KaTeX 的渲染容器
 */
export function renderDiagrams(base: Node): void {
  if (rootsIn(base).length == 0) return;
  const document = base.ownerDocument!;
  let scan = managers.get(document);
  if (!scan) {
    scan = createManager(document);
    managers.set(document, scan);
  }
  scan(base);
}
