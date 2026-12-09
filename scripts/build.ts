import { cp, mkdir, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { build } from "vite";
import { buildReceipt, sourceFingerprint } from "./build-info.ts";

const stage = ".build/candidate";
const sourceId = await sourceFingerprint();
await rm(stage, { recursive: true, force: true });
await build({ build: { outDir: `${stage}/web` } });
await build({
  configFile: false,
  resolve: {
    alias: {
      "occt-import-js": fileURLToPath(
        new URL("../src/client/features/previews/renderers/unsupported-step.ts", import.meta.url),
      ),
    },
  },
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __SKY_SOURCE_ID__: JSON.stringify(sourceId),
  },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: `${stage}/client`,
    lib: { entry: "src/plugin/client.tsx", formats: ["cjs"], fileName: () => "client.js" },
    rollupOptions: {
      external: [
        "react",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "react-dom",
        "react-dom/client",
      ],
      output: {
        banner:
          'window.__ModuleLoader__.load({id:"dsh-sky-canvas",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
        footer: "return module.exports;}});",
        inlineDynamicImports: true,
      },
    },
  },
});
await mkdir(stage + "/preview-static/pdfjs", { recursive: true });
await cp("node_modules/pdfjs-dist/build/pdf.mjs", stage + "/preview-static/pdf.mjs");
await cp(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  stage + "/preview-static/pdf.worker.min.mjs",
);
for (const directory of ["cmaps", "standard_fonts"])
  await cp("node_modules/pdfjs-dist/" + directory, stage + "/preview-static/pdfjs/" + directory, {
    recursive: true,
  });
await build({
  configFile: false,
  build: {
    outDir: stage + "/preview-static",
    emptyOutDir: false,
    lib: {
      entry: "src/client/features/previews/renderers/image.worker.ts",
      formats: ["es"],
      fileName: () => "image.worker.js",
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const transpiler = new Bun.Transpiler({ loader: "ts", target: "node" });
for await (const file of new Bun.Glob("**/*.ts").scan("src")) {
  if (file.startsWith("client/") || file.endsWith(".test.ts") || file === "server/dev.ts") continue;
  const source = await Bun.file(`src/${file}`).text();
  const code = transpiler
    .transformSync(source)
    .replace(/(from\s+["'][^"']+)\.ts(["'])/g, "$1.js$2");
  const output = `${stage}/${file.replace(/\.ts$/, ".js")}`;
  await Bun.write(output, code);
}
await mkdir(`${stage}/drizzle`, { recursive: true });
await cp("drizzle", `${stage}/drizzle`, { recursive: true });
if (sourceId !== (await sourceFingerprint()))
  throw new Error("Source changed during build; retry without replacing the running artifacts");
const receipt = await buildReceipt(stage, sourceId);
await Bun.write(`${stage}/build-info.json`, JSON.stringify(receipt, null, 2));
for (const command of [
  ["bun", "run", "scripts/client-smoke.ts", `${stage}/client/client.js`],
  ["bun", "run", "scripts/node-check.ts", `../${stage}`],
]) {
  const proc = Bun.spawn(command, { stdout: "inherit", stderr: "inherit" });
  if (await proc.exited) throw new Error("Staged smoke failed; previous dist is preserved");
}
await rm(".build/previous", { recursive: true, force: true });
if (await Bun.file("dist/plugin/index.js").exists()) await rename("dist", ".build/previous");
try {
  await rename(stage, "dist");
} catch (error) {
  await rename(".build/previous", "dist");
  throw error;
}
console.log(`Validated build promoted: ${receipt.buildId.slice(0, 12)}`);
