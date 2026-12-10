import { expect, test } from "bun:test";
import { en } from "./en/index.ts";
import { translate } from "./index.ts";
import { zh } from "./zh/index.ts";

test("every key has a non-empty English and Chinese string with matching placeholders", () => {
  const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(zh) as Array<keyof typeof zh>) {
    expect(zh[key].length).toBeGreaterThan(0);
    expect(en[key].length).toBeGreaterThan(0);
    expect(holes(en[key])).toEqual(holes(zh[key]));
  }
});

test("translate falls back to Chinese with parameters before the host binds a locale", () => {
  expect(translate("archive.exported", { name: "a.zip" })).toBe("已导出画布备份 a.zip");
  expect(translate("canvas.loadFailed", { status: 500 })).toBe("无法读取画布（500）");
});
