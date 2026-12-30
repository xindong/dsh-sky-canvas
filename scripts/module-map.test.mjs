import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import map from "../docs/module-map.json";
import { composerHints, exampleAt, groupOf } from "../src/client/features/composer/hints.ts";
import {
  categoryOf,
  extensionLabel,
  formatBytes,
} from "../src/client/features/previews/cards/file-info.ts";
import { frameBox } from "../src/shared/board/frames.ts";
import { planTidyMoves } from "../src/shared/board/tidy.ts";
import { cleanEdges, isotonic } from "../src/shared/board/tidyFans.ts";
import { ceilTo, floorTo, roundTo, shelf, skyline } from "../src/shared/board/tidyPack.ts";
import { playbookFromMarkdown, playbookToMarkdown } from "../src/shared/playbooks/markdown.ts";
import {
  normalizePlaybookKeywords,
  scorePlaybook,
  searchPlaybooks,
} from "../src/shared/playbooks/search.ts";
import { cleanGeneral, resolveGeneral } from "../src/shared/settings.ts";
import { load, pair } from "./module-map.mjs";

const script = join(import.meta.dirname, "module-map.mjs");
function run(...args) {
  const result = spawnSync("node", [script, ...args], { encoding: "utf8", cwd: tmpdir() });
  if (result.error) throw result.error;
  return { status: result.status, text: result.stdout + result.stderr };
}

function fixture(check) {
  const root = mkdtempSync(join(tmpdir(), "module-map-"));
  try {
    mkdirSync(join(root, "docs"));
    const modules = map.modules.map(({ id, name, paths, mode }) => {
      const files = mode === "exclusive" && paths.length ? [] : [`sample-${id}.ts`];
      if (id === "01") files.push("layout.ts");
      for (const path of files) writeFileSync(join(root, path), "throw Error('do not import')");
      return {
        id,
        name,
        mode,
        paths: files,
        copyAllowlist: [],
        notes: files.length ? "样例" : "此端无对应模块",
      };
    });
    const peer = { schemaVersion: 1, project: "sky-canvas", modules };
    const save = () => writeFileSync(join(root, "docs/module-map.json"), JSON.stringify(peer));
    save();
    check(root, peer, save);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

test("local map checks sources from outside the repository", () => {
  expect(run("--check").status).toBe(0);
  for (const id of ["01", "02", "03", "04"]) {
    const entry = map.modules.find((m) => m.id === id);
    const result = run(entry.targetSuffix);
    expect(result.status).toBe(0);
    expect(result.text).toContain(`${id} ${entry.name} [reuse]`);
    expect(result.text).toContain(entry.copyAllowlist[0]);
  }
});

test("read-only peer lookup supports multiple files, overlapping IDs and absent modules", () => {
  fixture((root) => {
    const peer = ["--peer", root];
    expect(run("--check", ...peer).status).toBe(0);
    expect(run(...peer, "01").text).toContain("sample-01.ts, layout.ts");
    const shared = run(...peer, "src/plugin/client.tsx");
    for (const id of ["22", "23", "26"]) expect(shared.text).toContain(`sample-${id}.ts`);
    expect(run(...peer, "20").text).toContain("本端：缺项");
    expect(run(...peer, "39").text).toContain("对端：缺项");
    const novel = run(...peer, "src/shared/board/new.ts");
    expect(novel.status).toBe(2);
    expect(novel.text).toContain("同目录候选 01");
    expect(run(...peer, "other/new.ts").text).toContain("人工");
  });
});

test("reject malformed maps, drift, missing paths and symlinks before offering advice", () => {
  fixture((root, peer, save) => {
    const local = load(join(import.meta.dirname, ".."), map.project);
    const original = structuredClone(peer);
    const bad = (mutate) => {
      Object.assign(peer, structuredClone(original));
      mutate(peer, peer.modules);
      save();
      expect(() => pair(local, load(root, "sky-canvas"))).toThrow();
    };
    bad((p) => {
      p.project = map.project;
    });
    bad((p) => {
      p.schemaVersion = 2;
    });
    bad((_, rows) => rows.pop());
    bad((_, rows) => rows.push(rows[0]));
    bad((_, rows) => {
      rows[0].mode = "local";
    });
    bad((_, rows) => {
      rows[1].name = "不同职责";
    });
    bad((_, rows) => {
      rows[2].paths = [];
    });
    bad((_, rows) => {
      rows[38].notes = "";
    });
    bad((_, rows) => {
      rows[38].paths = ["layout.ts"];
    });
    symlinkSync(root, join(root, "linked"));
    symlinkSync("layout.ts", join(root, "alias.ts"));
    for (const path of [
      "missing",
      "../x",
      "a\\b",
      "C:/x",
      "/x",
      "a//b",
      ".git/config",
      "linked/layout.ts",
      "alias.ts",
      "docs",
      "layout.ts",
    ]) {
      bad((_, rows) => {
        rows[0].paths[0] = path;
      });
    }
    expect(run("--peer").status).toBe(1);
    expect(run("src/../package.json").status).toBe(1);
  });
});

test("01 packs grid-aligned rows with label spacing, stable ties and wide items", () => {
  const spacing = { gap: 3, rowGap: 9, grid: 4 };
  expect([floorTo(7, 4), roundTo(7, 4), ceilTo(8 + 1e-10, 4)]).toEqual([4, 8, 8]);
  expect(skyline([], spacing, 1, 3)).toEqual({ placed: [], width: 0, height: 0 });
  const tile = { width: 9, height: 6, label: false };
  expect(
    shelf(
      [
        { ...tile, id: "a" },
        { ...tile, id: "b" },
        { ...tile, id: "c", width: 30, label: true },
      ],
      21,
      spacing,
    ),
  ).toEqual({
    placed: [
      { id: "a", x: 0, y: 0 },
      { id: "b", x: 12, y: 0 },
      { id: "c", x: 0, y: 16 },
    ],
    width: 30,
    height: 22,
  });
});

test("02 removes invalid edges and respects weighted order", () => {
  const edge = { source: "a", target: "b" };
  expect(
    cleanEdges(new Set(["a", "b"]), [
      edge,
      edge,
      { ...edge, target: "a" },
      { ...edge, source: "c" },
    ]),
  ).toEqual([edge]);
  expect(isotonic([5, 1, 8], [1, 3, 1])).toEqual([2, 2, 8]);
});

test("03 preserves quoted metadata and multiline text", () => {
  const input = {
    name: "暮色: 港口",
    description: "灯光",
    whenToUse: "傍晚",
    keywords: ["船", "night"],
    body: "第一帧\n第二帧",
  };
  expect(playbookFromMarkdown(playbookToMarkdown(input))).toEqual(input);
});

test("04 displays names and sizes without reading files", () => {
  expect(extensionLabel("draft.ZIP?rev=2")).toBe("ZIP");
  expect(categoryOf("", "model/gltf-binary")).toBe("model");
  expect(formatBytes(1536)).toBe("1.5 KB");
});

test("05 normalizes general display settings while dropping defaults and legacy keys", () => {
  expect(cleanGeneral({ grid: "dots", wheel: "mouse", track: true, motion: "invalid" })).toEqual({
    wheel: "mouse",
  });
  expect(resolveGeneral({ snap: "grid" })).toEqual({
    grid: "dots",
    motion: "system",
    wheel: "trackpad",
    snap: "grid",
  });
});

test("06 normalizes keywords, ranks playbook matches, and ties by usage count", () => {
  expect(normalizePlaybookKeywords("赛博, 霓虹、赛博  夜景")).toEqual(["赛博", "霓虹", "夜景"]);
  const base = {
    description: "光影",
    whenToUse: "海报",
    keywords: ["霓虹"],
    body: "高对比",
    source: "mine",
  };
  const a = { ...base, id: "pb_1", name: "霓虹街景", uses: 1 };
  const b = { ...base, id: "pb_2", name: "霓虹街景", uses: 5 };
  expect(scorePlaybook(a, "霓虹")).toBeGreaterThan(0.5);
  const res = searchPlaybooks([a, b], "霓虹", { page: 9, pageSize: 10 });
  expect([res.page, res.items.map((x) => x.id)]).toEqual([1, ["pb_2", "pb_1"]]);
});

test("07 groups canvas node types and wraps example indices", () => {
  expect([groupOf("image"), groupOf("markdown"), groupOf("processing")]).toEqual([
    "image",
    "text",
    "file",
  ]);
  const hints = composerHints(["image"], { locale: "en" });
  expect(exampleAt(hints, -1)).toBe(hints.examples.at(-1));
  expect(exampleAt({ lead: "empty", examples: [] }, 0)).toBeUndefined();
});

test("08 fits non-empty frames to children and shrinks oversized frames during whole-canvas tidy", () => {
  expect(frameBox({ x: 10, y: 20, width: 100, height: 100 }, [])).toEqual({
    x: 10,
    y: 20,
    width: 720,
    height: 400,
  });
  expect(
    frameBox({ x: 0, y: 0, width: 720, height: 400 }, [{ x: 100, y: 120, width: 200, height: 80 }]),
  ).toEqual({
    x: 76,
    y: 32,
    width: 248,
    height: 192,
  });
  const moves = planTidyMoves([
    { id: "f", type: "frame", x: 0, y: 0, width: 1400, height: 900 },
    { id: "c", type: "text", parentId: "f", x: 100, y: 120, width: 200, height: 80 },
    { id: "r", type: "text", x: 50, y: 50, width: 200, height: 80 },
  ]);
  expect(moves.find((m) => m.id === "f")?.size).toEqual({ width: 248, height: 192 });
});

test("56 and 57 require implemented interfaces on both sides", () => {
  fixture((root, peer, save) => {
    const local = load(join(import.meta.dirname, ".."), map.project);
    const byId = (id) => peer.modules.find((m) => m.id === id);
    const read = () => {
      save();
      return load(root, "sky-canvas");
    };
    expect(() => pair(local, read())).not.toThrow();
    for (const id of ["56", "57"]) {
      const row = byId(id),
        original = structuredClone(row);
      for (const patch of [
        { paths: [] },
        { mode: "adapt" },
        { copyAllowlist: ["copy"] },
        { name: "wrong" },
        { paths: ["../x"] },
        { paths: ["missing-file.ts"] },
        { mode: "exclusive" },
        { mode: "exclusive", paths: [] },
      ]) {
        Object.assign(row, patch);
        expect(read).toThrow();
        Object.assign(row, original);
      }
      read();
      const result = run("--peer", root, id);
      expect(result.status).toBe(0);
      expect(result.text).toContain("双方一致");
      expect(result.text).toContain("禁止直接复制");
      for (const patch of [
        { mode: "exclusive" },
        { mode: "exclusive", paths: [] },
        { paths: [] },
        { copyAllowlist: ["copy"] },
      ]) {
        const a = structuredClone(local),
          b = read();
        Object.assign(a.get(id), patch);
        expect(() => pair(a, b)).toThrow();
        expect(() => pair(b, a)).toThrow();
        Object.assign(b.get(id), patch);
        expect(() => pair(a, b)).toThrow();
      }
    }
  });
});
