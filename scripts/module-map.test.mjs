import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import map from "../docs/module-map.json";
import {
  categoryOf,
  extensionLabel,
  formatBytes,
} from "../src/client/features/previews/cards/file-info.ts";
import { cleanEdges, isotonic } from "../src/shared/board/tidyFans.ts";
import { ceilTo, floorTo, roundTo, shelf, skyline } from "../src/shared/board/tidyPack.ts";
import { playbookFromMarkdown, playbookToMarkdown } from "../src/shared/playbooks/markdown.ts";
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

test("only 56 may transition, 57 requires implemented interfaces on both sides", () => {
  fixture((root, peer, save) => {
    const local = load(join(import.meta.dirname, ".."), map.project);
    const byId = (id) => peer.modules.find((m) => m.id === id);
    const read = () => {
      save();
      return load(root, "sky-canvas");
    };
    for (const [a, b, valid] of [
      ["exclusive", "exclusive", true],
      ["interface", "exclusive", true],
      ["interface", "interface", true],
      ["exclusive", "interface", false],
    ]) {
      const trial = structuredClone(local);
      Object.assign(trial.get("56"), {
        mode: a,
        paths: a === "exclusive" ? [] : ["src/client/features/workflows/FlowPanel.tsx"],
      });
      byId("56").mode = b;
      const check = () => pair(trial, read());
      if (valid) expect(check).not.toThrow();
      else expect(check).toThrow();
    }
    byId("56").mode = "exclusive";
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
        ...(id === "57" ? [{ mode: "exclusive" }] : []),
      ]) {
        Object.assign(row, patch);
        expect(read).toThrow();
        Object.assign(row, original);
      }
      read();
      const result = run("--peer", root, id);
      expect(result.status).toBe(0);
      expect(result.text).toContain(
        id === "56" && local.get(id).mode === "interface" ? "过渡中" : "双方一致",
      );
      expect(result.text).toContain("禁止直接复制");
    }
    for (const patch of [{ mode: "exclusive" }, { paths: [] }, { copyAllowlist: ["copy"] }]) {
      const a = structuredClone(local),
        b = read();
      Object.assign(a.get("57"), patch);
      expect(() => pair(a, b)).toThrow();
      Object.assign(b.get("57"), patch);
      expect(() => pair(a, b)).toThrow();
    }
  });
});
