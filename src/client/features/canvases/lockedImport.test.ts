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
      return { created: ["n1", "n2"], failed: [] };
    },
    refresh: async (force) =>
      void log.push(`refresh:force=${force}:locked=${!!useFeedback.getState().operation}`),
    arrange: async (ids, onSettled) => {
      log.push(`arrange:${ids.join(",")}`);
      onSettled(2, 2);
    },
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
  expect(seen.map((s) => s?.progress)).toEqual([0, 0.375]); // uploads own the first 75%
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
    arrange: async () => void log.push("arrange"),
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
    upload: async () => ({ created: [], failed: [] }),
    refresh: async () => void called.push("refresh"),
    arrange: async () => void called.push("arrange"),
    fail: () => {},
  });
  expect(created).toEqual([]);
  expect(called).toEqual([]);
  expect(useFeedback.getState().operation?.title).toBe("exporting");
  expect(useFeedback.getState().notice?.error).toBe(true);
  release();
});

test("one bar: uploads fill the first three quarters, previews the rest; a failed file is reported and the rest still land", async () => {
  const bars: Array<number | undefined> = [];
  const log: string[] = [];
  const created = await lockedImport(files, undefined, {
    prepare: async () => {},
    upload: async ({ onProgress }) => {
      onProgress?.(1, 2, "b.md");
      bars.push(useFeedback.getState().operation?.progress);
      return { created: ["n1"], failed: ["a.md：unsupported"] };
    },
    refresh: async () => {},
    arrange: async (ids, onSettled) => {
      onSettled(1, 1);
      bars.push(useFeedback.getState().operation?.progress);
      log.push(`arranged:${ids}`);
    },
    fail: (text) => log.push(text),
  });
  expect(created).toEqual(["n1"]);
  expect(bars).toEqual([0.375, 1]);
  expect(log).toEqual(["arranged:n1"]);
  expect(useFeedback.getState().notice).toMatchObject({ error: true });
  expect(useFeedback.getState().notice?.title).toContain("a.md：unsupported");
});
