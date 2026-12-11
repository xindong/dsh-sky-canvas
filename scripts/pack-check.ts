export {};

const proc = Bun.spawn(["npm", "pack", "--dry-run", "--json"], {
  stdout: "pipe",
  stderr: "inherit",
});
const report = JSON.parse(await new Response(proc.stdout).text());
if (await proc.exited) throw new Error("npm pack failed");
const files = report[0].files.map((entry: { path: string }) => entry.path);
for (const path of [
  "dist/build-info.json",
  "dist/plugin/index.js",
  "dist/client/client.js",
  "dist/server/db/index.js",
  "dist/drizzle/schema.sql",
  "dist/preview-static/pdf.worker.min.mjs",
  "dist/preview-static/pdf.mjs",
  "dist/preview-static/image.worker.js",
  "dist/preview-static/pdfjs/standard_fonts/LiberationSans-Regular.ttf",
  "dist/preview-static/pdfjs/standard_fonts/LICENSE_LIBERATION",
  "dist/preview-static/pdfjs/cmaps/LICENSE",
  "dist/plugin/open-tool.js",
  "dist/plugin/playbook-tools.js",
  "dist/shared/playbooks/fallback.js",
  "cordis.patch.yml",
  "locale/en.json",
  "locale/zh.json",
  "assets/icon.webp",
  "docs/PLUGIN.md",
  "docs/PLUGIN.zh.md",
  "LICENSE",
]) {
  if (!files.includes(path)) throw new Error(`Missing artifact: ${path}`);
}
console.log(`Package files verified: ${files.length}`);
