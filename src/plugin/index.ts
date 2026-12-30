import { homedir } from "node:os";
import { join } from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-host-webserver";
import z from "@deepseek-ai/schemastery";
import { getRequestListener } from "@hono/node-server";
import { createDatabase } from "../server/db/index.ts";
import { ImportTracker } from "../server/features/canvases/importing.js";
import { SelectionRegistry } from "../server/features/conversations/selection.js";
import { masterKey, Providers } from "../server/features/generation/providers.js";
import { Generation } from "../server/features/generation/service.js";
import { download } from "../server/features/generation/transport.js";
import { PlaybookSync } from "../server/features/playbooks/cloud.js";
import { PlaybookStore } from "../server/features/playbooks/store.js";
import { WorkbenchCommands } from "../server/features/workbench/commands.js";
import { Workflows } from "../server/features/workflows/service.js";
import { createApp } from "../server/index.ts";
import { readBuildInfo } from "./build-info.js";
import { installCanvasSkill } from "./canvas-skill.js";
import { createCompiler } from "./compiler.js";
import { installCanvasContext } from "./context.js";
import { installGeneration } from "./generation.js";
import { installOpenTool } from "./open-tool.js";
import { installPlaybookTools } from "./playbook-tools.js";
import { createPromptPolisher } from "./polish.js";
import { installPreviewStatic } from "./preview-static.js";
import { installFlowTool } from "./run-flow.js";
import { installCanvasTools } from "./tools.js";
import { workflowLanguage } from "./workflow-language.js";
export const name = "dsh-sky-canvas";
export const inject = ["webServer", "tools", "agents", "workingDirectory", "skills", "llm"];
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
    const generation = new Generation(
      new Providers(database, await masterKey(join(config.dataDir, "generation.key"))),
      download,
      3000,
      createCompiler(ctx, commands),
    );
    yield () => generation.dispose();
    await generation.recover();
    const workflows = new Workflows(generation, workflowLanguage(ctx, commands));
    yield () => workflows.dispose();
    await workflows.recover();
    yield installGeneration(ctx, generation);
    const app = createApp({
      workflows,
      generation,
      database,
      selections,
      commands,
      imports,
      polish: createPromptPolisher(ctx),
      playbooks: { store: playbooks, sync },
      buildInfo: await readBuildInfo(),
    });
    void sync.sync();
    yield () => sync.dispose();
    yield () => commands.dispose();
    yield installCanvasContext(ctx, database, selections);
    yield installCanvasTools(
      ctx,
      database,
      selections,
      join(config.dataDir, "exports"),
      imports,
      generation,
    );
    yield installFlowTool(ctx, workflows, selections);
    yield installCanvasSkill(ctx);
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
  }, "sky-canvas: database, authenticated route and tools");
}
