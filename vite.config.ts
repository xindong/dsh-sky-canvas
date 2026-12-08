import devServer from "@hono/vite-dev-server";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    devServer({ entry: "src/server/dev.ts", exclude: [/^(?!\/sky-canvas\/api)/] }),
  ],
  build: { outDir: "dist/web" },
});
