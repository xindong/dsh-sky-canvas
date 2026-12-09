// Adapted from Cindy protocol/file-info.test.ts (MIT).
import { describe, expect, it } from "bun:test";
import { categoryOf, extensionLabel, extensionOf, fileCardInfo, formatBytes } from "./file-info.ts";

describe("extensionOf / extensionLabel", () => {
  it("取文件名最后一个扩展名，转小写", () => {
    expect(extensionOf("6951ecd35cb833fe07691b03.ZIP")).toBe("zip");
    expect(extensionOf("archive.tar.gz")).toBe("gz");
  });
  it("没有扩展名或不是字符串时为空", () => {
    expect(extensionOf("README")).toBe("");
    expect(extensionOf(undefined)).toBe("");
    expect(extensionOf("name.with space")).toBe("");
  });
  it("标签大写；取不到时用 MIME，再取不到用 FILE", () => {
    expect(extensionLabel("a.zip")).toBe("ZIP");
    expect(extensionLabel("noext", "application/zip")).toBe("ZIP");
    expect(extensionLabel("noext", "application/octet-stream")).toBe("FILE");
    expect(extensionLabel(undefined)).toBe("FILE");
  });
  it("超过 4 个字符截断并带省略号", () => {
    expect(extensionLabel("data.sqlite3")).toBe("SQL…");
    expect(extensionLabel("a.docx")).toBe("DOCX");
  });
});

describe("categoryOf", () => {
  it("按扩展名归类", () => {
    expect(categoryOf("a.zip")).toBe("archive");
    expect(categoryOf("robot.glb")).toBe("model");
    expect(categoryOf("page.fig")).toBe("design");
    expect(categoryOf("main.ts")).toBe("code");
    expect(categoryOf("sheet.csv")).toBe("data");
    expect(categoryOf("Inter.ttf")).toBe("font");
  });
  it("扩展名认不出时看 MIME，再认不出归为其他", () => {
    expect(categoryOf("noext", "application/x-tar")).toBe("archive");
    expect(categoryOf("noext", "font/woff2")).toBe("font");
    expect(categoryOf("x.dmg")).toBe("generic");
    expect(categoryOf(undefined)).toBe("generic");
  });
});

describe("formatBytes", () => {
  it("人类可读的大小", () => {
    expect(formatBytes(0)).toBe("");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2.4 MB");
    expect(formatBytes(18 * 1024 * 1024)).toBe("18 MB");
    expect(formatBytes(240 * 1024)).toBe("240 KB");
    expect(formatBytes("12")).toBe("");
  });
});

describe("fileCardInfo", () => {
  it("文件节点：名称、大小、大类齐全", () => {
    expect(
      fileCardInfo({
        type: "file",
        props: { name: "x.zip", mimeType: "application/zip", size: 2516582 },
      }),
    ).toEqual({ label: "ZIP", category: "archive", size: "2.4 MB" });
  });
  it("未注册类型没有名称时标签用类型名", () => {
    expect(fileCardInfo({ type: "sticky" }).label).toBe("STI…");
    expect(fileCardInfo({ type: "unknown-node" }).label).toBe("FILE");
  });
});
