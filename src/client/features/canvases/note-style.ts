import type { TextNodeTone } from "pixiboardjs";

export const STEPS = [12, 14, 16, 18, 20, 24, 28, 36, 44, 56, 72, 96, 128];
export const stepFont = (current: number, dir: -1 | 1) =>
  dir > 0
    ? (STEPS.find((s) => s > current + 0.5) ?? STEPS[STEPS.length - 1])
    : ([...STEPS].reverse().find((s) => s < current - 0.5) ?? STEPS[0]);
export const labels: Record<TextNodeTone, string> = {
  yellow: "黄色",
  blue: "蓝色",
  green: "绿色",
  pink: "粉色",
  purple: "紫色",
  neutral: "无色",
};
