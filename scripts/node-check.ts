import { existsSync } from "node:fs";

const preferred = process.env.DSH_NODE ?? "/opt/homebrew/opt/node/bin/node";
const node = existsSync(preferred) ? preferred : "node";
const version = Bun.spawnSync([node, "--version"]);
const major = Number(version.stdout.toString().trim().split(".")[0].slice(1));
if (version.exitCode || major < 24)
  throw new Error(
    "Node 24+ is required for the DSH host smoke; set DSH_NODE to the host executable",
  );
const proc = Bun.spawn(
  [node, "--experimental-strip-types", "scripts/node-smoke.ts", ...process.argv.slice(2)],
  { stdout: "inherit", stderr: "inherit" },
);
process.exit(await proc.exited);
