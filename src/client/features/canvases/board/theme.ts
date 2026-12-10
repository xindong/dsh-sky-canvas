import type { TextNodeTone, TextThemeResolver } from "pixiboardjs/core";

export const toneTokens: Record<TextNodeTone, string> = {
  yellow: "--dsw-static-amber-400",
  blue: "--dsw-static-blue-400",
  green: "--dsw-static-green-400",
  pink: "--dsw-static-red-400",
  purple: "--dsw-static-violet-400",
  neutral: "--dsw-alias-label-tertiary",
};
export function textTheme(host: HTMLElement): TextThemeResolver {
  const styles = getComputedStyle(host);
  const color = (name: string) => styles.getPropertyValue(name).trim();
  const surface = color("--dsw-alias-bg-layer-1"),
    foreground = color("--dsw-alias-label-primary");
  const pixel = document.createElement("canvas");
  pixel.width = pixel.height = 1;
  const context = pixel.getContext("2d", { willReadFrequently: true });
  const mix = (tone: string) => {
    if (!context) return surface;
    context.fillStyle = surface;
    context.fillRect(0, 0, 1, 1);
    context.globalAlpha = 0.18;
    context.fillStyle = tone;
    context.fillRect(0, 0, 1, 1);
    context.globalAlpha = 1;
    const data = context.getImageData(0, 0, 1, 1).data;
    return `rgb(${data[0]},${data[1]},${data[2]})`;
  };
  const palettes = Object.fromEntries(
    Object.entries(toneTokens).map(([tone, token]) => [
      tone,
      {
        background: mix(color(token)),
        border: color(token),
        text: foreground,
        skeleton: color(token),
      },
    ]),
  );
  return (variant, tone) =>
    variant === "plain"
      ? { background: "transparent", border: "transparent", text: foreground, skeleton: foreground }
      : palettes[tone];
}
