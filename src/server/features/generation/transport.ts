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
const authNames = /^(authorization|x-goog-api-key|xi-api-key|x-api-key|api-key)$/i;
/** Replaces whatever the definition sends with the provider's chosen authentication header. */
export function authHeaders(headers: Record<string, string>, auth: Provider["auth"], key: string) {
  const rest = Object.fromEntries(
    Object.entries(headers).filter(([name]) => !authNames.test(name)),
  );
  return auth === "bearer" ? { ...rest, Authorization: "Bearer " + key } : { ...rest, [auth]: key };
}
const stream = (body: ReadableStream) => body as unknown as AsyncIterable<Uint8Array>;
/** Refuses redirects, follows the job's cancellation and bounds the response size. */
export function guardedFetch(signal: AbortSignal) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const result = await fetch(url, {
      ...init,
      redirect: "error",
      signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal,
    });
    const limit = (init?.method === "POST" ? 96 : 4) * 1024 * 1024;
    const body = result.body ? await collect(stream(result.body), limit) : null;
    return new Response(body && new Uint8Array(body), {
      status: result.status,
      headers: result.headers,
    });
  }) as typeof fetch;
}
/** Reads the provider's model catalog. */
export async function models({ config, key }: Credentials, signal: AbortSignal) {
  const result = await guardedFetch(signal)(config.base + "/models", {
    headers: authHeaders({}, config.auth, key),
  });
  if (!result.ok) throw Error("catalog");
  return result.json();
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
