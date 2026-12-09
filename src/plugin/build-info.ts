import { readFile } from "node:fs/promises";
export interface BuildInfo {
  sourceId: string;
  buildId: string;
  artifacts: Record<string, string>;
}
export async function readBuildInfo(): Promise<BuildInfo | undefined> {
  try {
    return JSON.parse(await readFile(new URL("../build-info.json", import.meta.url), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" && import.meta.url.endsWith(".ts"))
      return undefined;
    throw error;
  }
}
