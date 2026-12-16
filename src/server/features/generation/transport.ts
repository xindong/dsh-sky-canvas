import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList } from "node:net";
import type { Provider } from "../../../shared/schemas/generation.js";
export type Credentials = { config: Provider; key: string };
export class Rejected extends Error {
  constructor(readonly status: number) {
    super("provider rejected");
  }
}
async function collect(stream: AsyncIterable<Uint8Array>, limit: number) {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > limit) throw Error("oversized response");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function call(
  { config, key }: Credentials,
  path: string,
  signal: AbortSignal,
  payload?: unknown,
) {
  const headers = new Headers();
  if (config.auth === "bearer") headers.set("Authorization", "Bearer " + key);
  else headers.set(config.auth, key);
  const form = payload instanceof FormData;
  if (payload && !form) headers.set("Content-Type", "application/json");
  const result = await fetch(config.base + path, {
    method: payload ? "POST" : "GET",
    headers,
    body: form ? payload : JSON.stringify(payload),
    signal,
    redirect: "error",
  });
  if (!result.ok || !result.body) {
    await result.body?.cancel();
    if (result.status >= 400 && result.status < 500 && result.status !== 408)
      throw new Rejected(result.status);
    throw Error("uncertain");
  }
  const body = await collect(
    result.body as unknown as AsyncIterable<Uint8Array>,
    (payload ? 96 : 4) * 1024 * 1024,
  );
  return JSON.parse(body.toString());
}
// No auth forwarding, redirects or second DNS resolution for provider-generated URLs.
const denied = new BlockList();
for (const pair of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/3",
]) {
  const [ip, bits] = pair.split("/");
  denied.addSubnet(ip, Number(bits));
}
export async function download(raw: string, signal: AbortSignal) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw Error("url");
  const { address } = await lookup(url.hostname, { family: 4 });
  if (denied.check(address)) throw Error("private address");
  return new Promise<Buffer>((resolve, reject) => {
    get(
      url,
      {
        agent: false,
        signal,
        family: 4,
        lookup: (_host, _options, done) => done(null, address, 4),
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(Error("download"));
          return;
        }
        collect(res, 128 * 1024 * 1024).then(resolve, reject);
      },
    ).on("error", reject);
  });
}
