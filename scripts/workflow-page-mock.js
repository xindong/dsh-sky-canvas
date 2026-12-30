/** Temporary OpenAI-compatible loopback server for the workflow page check. */
import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

const pngChunk = (kind, body) => {
  const type = Buffer.from(kind);
  const result = Buffer.alloc(body.length + 12);
  result.writeUInt32BE(body.length);
  type.copy(result, 4);
  body.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([type, body])), body.length + 8);
  return result;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(8, 0);
header.writeUInt32BE(8, 4);
header[8] = 8;
header[9] = 2;
const png = () =>
  Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk(
      "IDAT",
      deflateSync(
        Buffer.concat(
          Array.from({ length: 8 }, () => Buffer.concat([Buffer.alloc(1), randomBytes(24)])),
        ),
      ),
    ),
    pngChunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
let calls = 0;
let llmCalls = 0;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.argv[2] ?? 0),
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/calls")
      return Response.json(
        { calls, llmCalls },
        { headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:5188" } },
      );
    if (req.method === "POST" && /^\/images\/(generations|edits)$/.test(path)) {
      calls++;
      const body = await req.json().catch(() => ({}));
      const prompt = String(body?.prompt ?? "");
      await Bun.sleep(prompt.includes("slow-hold") ? 1800 : 450);
      const count = prompt.includes("multi-2") ? 2 : 1;
      return Response.json({
        data: Array.from({ length: count }, () => ({ b64_json: png() })),
      });
    }
    if (req.method === "POST" && path === "/chat/completions") {
      llmCalls++;
      const { model, messages } = await req.json();
      const prompt = JSON.stringify(messages);
      const input = { prompt: "$PROMPT" };
      if (prompt.includes("#edit")) input.images = [{ image_url: "$IMG_1" }];
      const answer = JSON.stringify({ status: "ready", input });
      const chunks = [
        { delta: { role: "assistant" }, finish_reason: null },
        { delta: { content: answer }, finish_reason: null },
        { delta: {}, finish_reason: "stop" },
      ];
      return new Response(
        chunks
          .map(
            (choice) =>
              "data: " +
              JSON.stringify({
                id: "chatcmpl-fixture",
                object: "chat.completion.chunk",
                model,
                created: 0,
                choices: [{ index: 0, ...choice }],
              }) +
              "\n\n",
          )
          .join("") + "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    return new Response("Unexpected fixture endpoint", { status: 404 });
  },
});
console.log(server.url.origin);
