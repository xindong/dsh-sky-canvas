import { cp, mkdir, rm } from "node:fs/promises";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { build } from "vite";

await rm("dist", { recursive: true, force: true });
await build();
await build({
  configFile: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist/client",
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
const transpiler = new Bun.Transpiler({ loader: "ts", target: "node" });
for await (const file of new Bun.Glob("**/*.ts").scan("src")) {
  if (file.startsWith("client/") || file.endsWith(".test.ts") || file === "server/dev.ts") continue;
  const source = await Bun.file(`src/${file}`).text();
  const code = transpiler
    .transformSync(source)
    .replace(/(from\s+["'][^"']+)\.ts(["'])/g, "$1.js$2");
  const output = `dist/${file.replace(/\.ts$/, ".js")}`;
  await Bun.write(output, code);
}
await mkdir("dist/drizzle", { recursive: true });
await cp("drizzle", "dist/drizzle", { recursive: true });
