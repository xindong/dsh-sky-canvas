// Source: Cindy sky-canvas protocol/settings.ts (MIT), reduced to the general category.
/**
 * 「设置 → 通用」：只保存改过的字段，缺省即默认值。
 * grid 背景网格；motion 动画；wheel 滚轮习惯；snap 拖动吸附。
 */
export type GridMode = "dots" | "lines" | "none";
export type MotionMode = "system" | "full" | "reduce";
export type WheelMode = "trackpad" | "mouse";
export type SnapMode = "nodes" | "grid" | "none";
export type GeneralSettings = {
  grid?: GridMode;
  motion?: MotionMode;
  wheel?: WheelMode;
  snap?: SnapMode;
};
export const DEFAULT_GENERAL: Required<GeneralSettings> = {
  grid: "dots",
  motion: "system",
  wheel: "trackpad",
  snap: "nodes",
};
const CHOICES: { [K in keyof GeneralSettings]-?: readonly NonNullable<GeneralSettings[K]>[] } = {
  grid: ["dots", "lines", "none"],
  motion: ["system", "full", "reduce"],
  wheel: ["trackpad", "mouse"],
  snap: ["nodes", "grid", "none"],
};
/** 只留合法且不同于默认的字段（读、写都走这里） */
export function cleanGeneral(value: unknown): GeneralSettings {
  const out: Record<string, string> = {};
  if (!value || typeof value !== "object") return out;
  for (const key of Object.keys(CHOICES) as Array<keyof GeneralSettings>) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string" && (CHOICES[key] as readonly string[]).includes(v)) {
      if (v !== DEFAULT_GENERAL[key]) out[key] = v;
    }
  }
  return out as GeneralSettings;
}
export const resolveGeneral = (settings?: GeneralSettings): Required<GeneralSettings> => ({
  ...DEFAULT_GENERAL,
  ...cleanGeneral(settings),
});
