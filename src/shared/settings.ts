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

/** 「设置 → 发送」：只有「你的偏好」，随画布选区资料一起交给 Agent。 */
export type PrefsLocale = "zh-CN" | "en";
export type SendSettings = { preferences?: string };
export const MAX_PREFERENCES = 4000;
export const DEFAULT_PREFERENCES: Record<PrefsLocale, string> = {
  "zh-CN": [
    "1. 如果是图片、视频、音频或 3D 等媒体生成需求，优先使用当前可用的媒体生成插件进行生成。",
    "2. 结果尽量通过 draw_canvas 以节点形式放回画布，并和依据的节点连好线。",
  ].join("\n"),
  en: [
    "1. For image, video, audio, or 3D generation requests, use an available media generation plugin.",
    "2. Wherever possible, place results back onto the canvas as nodes with draw_canvas, connected to the nodes they are based on.",
  ].join("\n"),
};
/** 保存为空字符串表示用户清空了（不附加），所以空串要保留；没保存过才用默认。 */
export function cleanSend(value: unknown): SendSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>).preferences : undefined;
  return typeof raw === "string" ? { preferences: raw.slice(0, MAX_PREFERENCES) } : {};
}
export function resolvePreferences(locale: PrefsLocale, send?: SendSettings): string {
  return send?.preferences === undefined ? DEFAULT_PREFERENCES[locale] : send.preferences.trim();
}
