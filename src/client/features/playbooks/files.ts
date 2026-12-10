import { strFromU8, unzipSync } from "fflate";
import { translate } from "../../i18n/index.ts";

export type PlaybookSource = { name: string; text: string };
const MAX_ENTRIES = 500;
const MAX_EXPANDED = 20 * 1024 * 1024;
const isMarkdown = (name: string) => /\.(md|markdown)$/i.test(name);
const isZip = (file: File) => /\.zip$/i.test(file.name) || /zip/.test(file.type);

/** Pull Markdown entries out of a zip: skips folders, README and macOS resource forks. */
export function readPlaybookZip(bytes: Uint8Array): PlaybookSource[] {
  let expanded = 0;
  let count = 0;
  const entries = unzipSync(bytes, {
    filter: (entry) => {
      count += 1;
      expanded += entry.originalSize;
      if (count > MAX_ENTRIES || expanded > MAX_EXPANDED)
        throw new Error(translate("pb.zipTooBig"));
      const base = entry.name.split("/").pop() ?? entry.name;
      return (
        isMarkdown(entry.name) &&
        !entry.name.startsWith("__MACOSX/") &&
        !base.startsWith(".") &&
        !/^readme\.(md|markdown)$/i.test(base)
      );
    },
  });
  return Object.entries(entries).map(([name, data]) => ({
    name: name.split("/").pop() ?? name,
    text: strFromU8(data),
  }));
}

/** Expand picked files (Markdown or zip) into Markdown sources. */
export async function collectPlaybookSources(files: File[]): Promise<PlaybookSource[]> {
  const sources: PlaybookSource[] = [];
  for (const file of files) {
    if (isZip(file)) {
      const entries = readPlaybookZip(new Uint8Array(await file.arrayBuffer()));
      if (!entries.length) throw new Error(translate("pb.zipEmpty", { name: file.name }));
      sources.push(...entries);
    } else sources.push({ name: file.name, text: await file.text() });
  }
  return sources;
}
