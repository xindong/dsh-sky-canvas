import { Filter, UniformGroup } from "pixi.js";
import { DISSOLVE_PARAMS } from "./params.ts";
import { getProgram } from "./program.ts";
import { colorToRgb01, isDarkTheme, themeColor } from "./theme.ts";

type FilterOptions = { padding?: number; glowWidth?: number; initialProgress?: number };

export function createDissolveFilter(
  sizeW: number,
  sizeH: number,
  seed: number,
  options: FilterOptions = {},
): { filter: Filter; uniforms: Record<string, number> } {
  const glowColor = colorToRgb01(themeColor("--sky-select", 0x262626));
  const group = new UniformGroup({
    uSize: { value: new Float32Array([Math.max(1, sizeW), Math.max(1, sizeH)]), type: "vec2<f32>" },
    uProgress: { value: options.initialProgress ?? 0, type: "f32" },
    uCellPx: { value: DISSOLVE_PARAMS.cellPx, type: "f32" },
    uJitter: { value: DISSOLVE_PARAMS.jitter, type: "f32" },
    uSpan: { value: DISSOLVE_PARAMS.span, type: "f32" },
    uWarp: { value: DISSOLVE_PARAMS.warp, type: "f32" },
    uGlowWidth: { value: options.glowWidth ?? DISSOLVE_PARAMS.glowWidth, type: "f32" },
    uGlowIntensity: { value: DISSOLVE_PARAMS.glowIntensity, type: "f32" },
    uSeed: { value: seed, type: "f32" },
    uIsDark: { value: isDarkTheme() ? 1 : 0, type: "f32" },
    uGlowColor: { value: new Float32Array(glowColor), type: "vec3<f32>" },
  });
  const filter = new Filter({
    glProgram: getProgram(),
    padding: options.padding ?? 4,
    antialias: "inherit",
    resources: { dissolveUniforms: group },
  });
  return { filter, uniforms: group.uniforms as unknown as Record<string, number> };
}
