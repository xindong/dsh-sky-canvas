import { expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import { collectPlaybookSources, readPlaybookZip } from "./files.ts";

const zip = zipSync({
  "pack/a.md": strToU8("# A\nbody"),
  "pack/sub/b.markdown": strToU8("# B"),
  "pack/README.md": strToU8("readme"),
  "pack/c.txt": strToU8("skip"),
  "__MACOSX/pack/._a.md": strToU8("junk"),
});

test("zip import keeps only playbook Markdown files", () => {
  const names = readPlaybookZip(zip)
    .map((entry) => entry.name)
    .sort();
  expect(names).toEqual(["a.md", "b.markdown"]);
});

test("mixed picks expand zips and plain Markdown; empty zips fail loudly", async () => {
  const sources = await collectPlaybookSources([
    new File([zip.slice()], "pack.zip", { type: "application/zip" }),
    new File(["# Solo"], "solo.md"),
  ]);
  expect(sources.map((source) => source.name).sort()).toEqual(["a.md", "b.markdown", "solo.md"]);
  const empty = new File([zipSync({ "x.txt": strToU8("x") }).slice()], "empty.zip");
  await expect(collectPlaybookSources([empty])).rejects.toThrow("没有找到");
});
