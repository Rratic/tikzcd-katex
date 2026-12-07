import type katex from "katex";
import { registerTikzcdEnvironment } from "./adapter/environment";
import { renderDiagrams } from "./render/diagram";
import type { DiagramSpacingKey } from "./model/diagram";
import { rowSizes, columnSizes } from "./model/diagram";

const installed = new WeakSet<object>();

/** 在 KaTeX 实例上安装 Tikzcd-KaTeX 环境 */
export function installTikzcd(instance: typeof katex): void {
  // 避免重复安装
  if (installed.has(instance)) return;

  registerTikzcdEnvironment(instance);

  // 补充独立渲染
  const render = instance.render;
  instance.render = (expression, base, options) => {
    render.call(instance, expression, base, options);
    renderDiagrams(base);
  };

  installed.add(instance);
}

/** 设置全局样式 */
export function setTikzcdStyle(key: DiagramSpacingKey, name: string, value: number): void {
  if (key !== "row sep" && key !== "column sep" && key !== "sep") {
    throw new TypeError("tikzcd style key must be 'row sep', 'column sep' or 'sep'");
  }
  if (typeof name !== "string" || !name.trim()) {
    throw new TypeError("tikzcd size name must be a non-empty string");
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError("tikzcd spacing must be a finite non-negative number in em");
  }
  if (key !== "column sep") rowSizes.set(name.trim(), value);
  if (key !== "row sep") columnSizes.set(name.trim(), value);
}
