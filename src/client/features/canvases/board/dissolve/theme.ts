let probe: CanvasRenderingContext2D | null | undefined;

/** Resolve a workbench CSS variable (any CSS colour syntax) to 0xRRGGBB. */
export function themeColor(name: string, fallback: number): number {
  const root = document.querySelector("[data-sky-workbench]") ?? document.documentElement;
  const value = getComputedStyle(root).getPropertyValue(name).trim();
  if (!value) return fallback;
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return fallback;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = probe.getImageData(0, 0, 1, 1).data;
  return a ? (r << 16) | (g << 8) | b : fallback;
}

export function colorToRgb01(color: number): [number, number, number] {
  return [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
}

export function isDarkTheme(): boolean {
  const [r, g, b] = colorToRgb01(themeColor("--sky-surface", 0xf8f8f6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.45;
}
