import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const calls: string[] = [];
let loaded = false;
const bundle = await readFile(process.argv[2] ?? "dist/client/client.js", "utf8");
assert.ok(!/\bprocess\.env\.NODE_ENV\b/.test(bundle), "Browser bundle must resolve NODE_ENV");
runInNewContext(
  bundle,
  {
    window: {
      navigator: { userAgent: "DSH client smoke", platform: "MacIntel" },
      __ModuleLoader__: {
        load(module: {
          id: string;
          factory(require: (name: string) => unknown): { apply: unknown; inject: string[] };
        }) {
          assert.equal(module.id, "dsh-sky-canvas");
          const plugin = module.factory((name) => {
            calls.push(name);
            assert.ok(
              [
                "react",
                "react/jsx-runtime",
                "react/jsx-dev-runtime",
                "react-dom",
                "react-dom/client",
              ].includes(name),
            );
            return require(name);
          });
          assert.equal(typeof plugin.apply, "function");
          assert.ok(
            plugin.inject.includes("sessions") &&
              plugin.inject.includes("conversation") &&
              plugin.inject.includes("layout"),
          );
          loaded = true;
        },
      },
    },
    TextEncoder,
    TextDecoder,
    URL,
    queueMicrotask,
    setTimeout,
    clearTimeout,
    performance,
    location: { origin: "http://localhost" },
    navigator: { userAgent: "DSH client smoke", platform: "MacIntel" },
  },
  { timeout: 10_000 },
);
assert.ok(loaded);
assert.ok(calls.includes("react"));
console.log("Client ModuleLoader + shared React smoke passed");
