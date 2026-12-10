import { afterEach, expect, test } from "bun:test";
import { beginOperation, useFeedback } from "./feedback.ts";
import { lockedImport } from "./lockedImport.ts";

afterEach(() => useFeedback.setState({ operation: undefined, notice: undefined }));
const files = [new File(["a"], "a.md"), new File(["b"], "b.md")];

test("import holds the global card with progress, then unlocks before pulling once", async () => {
  const log: string[] = [];
  const seen: Array<{ subtitle?: string; progress?: number } | undefined> = [];
  const created = await lockedImport(files, undefined, {
    prepare: async () => void log.push("prepare"),
    upload: async ({ onProgress }) => {
      log.push(`locked:${!!useFeedback.getState().operation}`);
      for (const [i, file] of files.entries()) {
        onProgress?.(i, files.length, file.name);
        seen.push(useFeedback.getState().operation);
      }
      return ["n1", "n2"];
    },
    refresh: async (force) =>
      void log.push(`refresh:force=${force}:locked=${!!useFeedback.getState().operation}`),
    arrange: (ids) => void log.push(`arrange:${ids.join(",")}`),
    fail: (text) => log.push(`fail:${text}`),
  });
  expect(created).toEqual(["n1", "n2"]);
  expect(log).toEqual([
    "prepare",
    "locked:true",
    "refresh:force=true:locked=true",
    "arrange:n1,n2",
  ]);
  expect(useFeedback.getState().operation).toBeUndefined();
  expect(seen.map((s) => s?.progress)).toEqual([0, 0.5]);
  expect(seen[1]?.subtitle).toContain("b.md");
  expect(useFeedback.getState().notice?.error).toBe(false);
});

test("a failing upload still unlocks, reports, and reconciles", async () => {
  const log: string[] = [];
  await lockedImport(files, undefined, {
    prepare: async () => {},
    upload: async () => {
      throw new Error("boom");
    },
    refresh: async () => void log.push("refresh"),
    arrange: () => void log.push("arrange"),
    fail: (text) => log.push(text),
  });
  expect(log).toEqual(["Error: boom", "refresh"]);
  expect(useFeedback.getState().operation).toBeUndefined();
});

test("another operation in progress refuses the import without touching anything", async () => {
  const release = beginOperation("exporting", "…");
  const called: string[] = [];
  const created = await lockedImport(files, undefined, {
    prepare: async () => void called.push("prepare"),
    upload: async () => [],
    refresh: async () => void called.push("refresh"),
    arrange: () => void called.push("arrange"),
    fail: () => {},
  });
  expect(created).toEqual([]);
  expect(called).toEqual([]);
  expect(useFeedback.getState().operation?.title).toBe("exporting");
  expect(useFeedback.getState().notice?.error).toBe(true);
  release();
});
