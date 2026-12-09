import { createHash } from "node:crypto";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
export async function sourceFingerprint() {
  const paths = [];
  for await (const file of new Bun.Glob("{src,scripts,drizzle}/**/*.{ts,tsx,js,css,sql,py}").scan(
    ".",
  ))
    paths.push(file);
  paths.push("package.json", "bun.lock", "vite.config.ts", "tsconfig.json", "biome.json");
  const parts = await Promise.all(
    paths
      .sort()
      .map(async (path) => [path, digest(new Uint8Array(await Bun.file(path).arrayBuffer()))]),
  );
  return digest(JSON.stringify(parts));
}
export async function buildReceipt(directory: string, sourceId: string) {
  const artifacts: Record<string, string> = {};
  const paths = [];
  for await (const path of new Bun.Glob("**/*").scan({ cwd: directory, onlyFiles: true }))
    paths.push(path);
  for (const path of paths.sort())
    artifacts[path] = digest(new Uint8Array(await Bun.file(`${directory}/${path}`).arrayBuffer()));
  return { sourceId, buildId: digest(JSON.stringify(artifacts)), artifacts };
}
