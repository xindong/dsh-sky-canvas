import type { Graphics } from "pixi.js";
import type { FileCategory } from "./file-info.ts";
export type Pt = [number, number];
type Draw = (g: Graphics) => void;

export const poly = (g: Graphics, points: Pt[]) => g.poly(points.flat(), true);
const line = (g: Graphics, ...points: Pt[]) => {
  g.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) g.lineTo(p[0], p[1]);
};

/** 类别小图标：100×100 的单位框，只描线（调用方负责 stroke 与缩放） */
export const GLYPHS: Record<Exclude<FileCategory, "font">, Draw> = {
  archive: (g) => {
    line(g, [50, 6], [50, 72]);
    for (let i = 0; i < 6; i++) line(g, [i % 2 ? 34 : 66, 14 + i * 11], [50, 14 + i * 11]);
    g.roundRect(38, 72, 24, 24, 3);
    line(g, [50, 80], [50, 88]);
  },
  model: (g) => {
    poly(g, [
      [50, 6],
      [88, 28],
      [88, 72],
      [50, 94],
      [12, 72],
      [12, 28],
    ]);
    line(g, [12, 28], [50, 50], [88, 28]);
    line(g, [50, 50], [50, 94]);
  },
  design: (g) => {
    poly(g, [
      [50, 6],
      [72, 42],
      [62, 70],
      [38, 70],
      [28, 42],
    ]);
    g.circle(50, 44, 5);
    line(g, [50, 49], [50, 70]);
    line(g, [32, 86], [68, 86]);
  },
  code: (g) => {
    line(g, [34, 26], [10, 50], [34, 74]);
    line(g, [66, 26], [90, 50], [66, 74]);
    line(g, [57, 20], [43, 80]);
  },
  data: (g) => {
    g.rect(10, 18, 80, 64);
    line(g, [10, 39], [90, 39]);
    line(g, [10, 60], [90, 60]);
    line(g, [37, 18], [37, 82]);
    line(g, [63, 18], [63, 82]);
  },
  generic: (g) => {
    line(g, [20, 32], [80, 32]);
    line(g, [20, 52], [80, 52]);
    line(g, [20, 72], [58, 72]);
  },
};
