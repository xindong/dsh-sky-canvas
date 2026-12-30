import { GraphicsPath } from "pixi.js";

// Lucide "sparkles" (ISC), drawn natively by Pixi.
export const sparkles = new GraphicsPath(
  "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z M20 2v4 M22 4h-4",
);
export const FONT = "system-ui, -apple-system, sans-serif";
export const labels: Record<string, [string, string]> = {
  idle: ["点击开始生成", "Click to generate"],
  submitting: ["提交中", "Submitting"],
  running: ["生成中", "Generating"],
  succeeded: ["已完成", "Completed"],
  unknown: ["待核实", "Check status"],
  cancelled: ["已取消", "Cancelled"],
  failed: ["已失败", "Failed"],
};
/** Download states reuse the running and failed looks. */
export function phase(raw = "idle") {
  return raw === "downloading" ? "running" : raw === "retry" ? "failed" : raw;
}
// 亮色主题下卡片从浅底转为深底，星芒颜色随底色渐变。
export function mixColor(from: number, to: number, amount: number) {
  const channel = (shift: number) =>
    Math.round(((from >> shift) & 255) * (1 - amount) + ((to >> shift) & 255) * amount);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
