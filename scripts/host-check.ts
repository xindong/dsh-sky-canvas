import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildReceipt, sourceFingerprint } from "./build-info.ts";

const expected = JSON.parse(await readFile("dist/build-info.json", "utf8"));
assert.equal(
  expected.sourceId,
  await sourceFingerprint(),
  "Source changed after build; run host:refresh again",
);
const source = await readFile(join(homedir(), "Library/Logs/dsh-sky-canvas/dsh.log"), "utf8");
const launch = source.match(/dsh web: (http:\/\/127\.0\.0\.1:5188\/\S*)/)?.[1];
if (!launch) throw new Error("Cannot find the running sky-canvas profile launch receipt");
// Use the host's standard owner-cookie exchange. Never print or persist the token/cookie.
const login = await fetch(launch, { redirect: "manual", signal: AbortSignal.timeout(5000) });
if (login.status !== 303) throw new Error("Local owner login exchange failed");
const cookie = login.headers
  .getSetCookie()
  .map((value) => value.split(";", 1)[0])
  .join("; ");
const response = await fetch("http://127.0.0.1:5188/sky-canvas/api/health", {
  headers: { cookie },
  signal: AbortSignal.timeout(5000),
});
if (!response.ok) throw new Error(`Running plugin health failed: ${response.status}`);
const health = await response.json();
assert.equal(health.runtime, "node");
assert.equal(health.build?.buildId, expected.buildId, "The running plugin is not the new build");
assert.equal(health.build?.sourceId, expected.sourceId, "The running plugin has stale sources");
const actual = await buildReceipt("dist", expected.sourceId);
for (const [path, hash] of Object.entries(expected.artifacts)) {
  assert.equal(actual.artifacts[path], hash, `Built artifact changed: ${path}`);
}
console.log(`Running Node plugin verified: ${expected.buildId.slice(0, 12)}`);
