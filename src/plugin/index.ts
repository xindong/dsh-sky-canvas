import { homedir } from "node:os";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-host-webserver";
import { defineTool } from "@deepseek-ai/dsh-tools";
import z from "@deepseek-ai/schemastery";
import { getRequestListener } from "@hono/node-server";
import { createDatabase } from "../server/db/index.ts";
import { ImportTracker } from "../server/features/canvases/importing.js";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { PlaybookSync } from "../server/features/playbooks/cloud.js";
import { PlaybookStore } from "../server/features/playbooks/store.js";
import { WorkbenchCommands } from "../server/features/workbench/commands.js";
import { createApp } from "../server/index.ts";
import { readBuildInfo } from "./build-info.js";
import { installCanvasContext } from "./context.js";
import { installOpenTool } from "./open-tool.js";
import { installPlaybookTools } from "./playbook-tools.js";
import { installPreviewStatic } from "./preview-static.js";
import { installCanvasTools } from "./tools.js";
export const name = "dsh-sky-canvas";
export const inject = ["webServer", "tools", "agents", "workingDirectory"];
export const Config = z.object({
  dataDir: z.string().default(join(homedir(), ".local/share/dsh-sky-canvas")),
});
export interface Config {
  dataDir: string;
}
export function apply(ctx: Context, config: Config) {
  ctx.effect(async function* () {
    const database = await createDatabase(join(config.dataDir, "canvas.db"));
    yield () => database.close();
    const selections = new SelectionRegistry();
    const commands = new WorkbenchCommands();
    const imports = new ImportTracker();
    const playbooks = new PlaybookStore(database);
    const sync = new PlaybookSync(database);
    const app = createApp({
      database,
      selections,
      commands,
      imports,
      playbooks: { store: playbooks, sync },
      buildInfo: await readBuildInfo(),
    });
    void sync.sync();
    yield () => sync.dispose();
    yield () => commands.dispose();
    yield installCanvasContext(ctx, database, selections);
    yield installCanvasTools(ctx, database, selections, join(config.dataDir, "exports"), imports);
    yield installOpenTool(ctx, database, commands);
    yield installPlaybookTools(ctx, playbooks, sync);
    const listener = getRequestListener(app.fetch);
    const disposeRoute = ctx.webServer.register({
      kind: "prefix",
      path: "/sky-canvas/api",
      auth: "required",
      handler: async (req, res, peer) => {
        if (peer?.principal.kind !== "owner") {
          res.writeHead(403);
          res.end();
          return;
        }
        await listener(req, res);
      },
    });
    yield disposeRoute;
    for (const dispose of installPreviewStatic(ctx)) yield dispose;
    const disposeTool = ctx.tools.register(
      defineTool({
        name: "sky_canvas_list",
        environment: "independent",
        description:
          "List local canvases independently of conversation sessions. This tool is read-only.",
        parameters: {},
        output: {
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              items: {
                type: "array",
                required: true,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    id: { type: "string", required: true },
                    name: { type: "string", required: true },
                    createdAt: { type: "string", required: true },
                    updatedAt: { type: "string", required: true },
                  },
                },
              },
            },
          },
          render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
        },
        async execute(_args, exec) {
          exec.signal.throwIfAborted();
          const response = await app.request("/sky-canvas/api/canvases");
          if (!response.ok) throw new Error("Cannot list canvases");
          return response.json();
        },
      }),
    );
    yield disposeTool;
  }, "sky-canvas: database, authenticated route and tool");
}
