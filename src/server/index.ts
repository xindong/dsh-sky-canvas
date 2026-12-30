import { Hono } from "hono";
import type { BuildInfo } from "../plugin/build-info.js";
import type { CanvasDatabase } from "./db/index.js";
import { EventHub } from "./events/hub.js";
import { createArchiveRoutes } from "./features/archives/archives.routes.js";
import { createAssetRoutes } from "./features/assets/assets.routes.js";
import { createImportRoutes } from "./features/assets/import.routes.js";
import { createCanvasRoutes } from "./features/canvases/canvases.routes.js";
import { createDocumentRoutes } from "./features/canvases/documents.routes.js";
import { ImportTracker } from "./features/canvases/importing.js";
import { createPolishRoutes, type PolishPrompt } from "./features/conversations/polish.routes.js";
import { SelectionRegistry } from "./features/conversations/selection.js";
import { createSelectionRoutes } from "./features/conversations/selection.routes.js";
import { createEventRoutes } from "./features/events/events.routes.js";
import { generationRoutes } from "./features/generation/routes.js";
import type { Generation } from "./features/generation/service.js";
import { createImageRoutes } from "./features/images/images.routes.js";
import type { PlaybookSync } from "./features/playbooks/cloud.js";
import { createPlaybookRoutes } from "./features/playbooks/playbooks.routes.js";
import { PlaybookStore } from "./features/playbooks/store.js";
import { createPreviewRoutes } from "./features/previews/previews.routes.js";
import { createSettingsRoutes } from "./features/settings/settings.routes.js";
import { WorkbenchCommands } from "./features/workbench/commands.js";
import { createWorkbenchRoutes } from "./features/workbench/workbench.routes.js";
import { workflowRoutes } from "./features/workflows/routes.js";
import type { Workflows } from "./features/workflows/service.js";

const VERSION = "0.1.0";

export function createApp({
  database,
  selections = new SelectionRegistry(),
  buildInfo,
  commands = new WorkbenchCommands(),
  imports = new ImportTracker(),
  playbooks,
  polish,
  generation,
  workflows,
}: {
  database: CanvasDatabase;
  selections?: SelectionRegistry;
  buildInfo?: BuildInfo;
  commands?: WorkbenchCommands;
  imports?: ImportTracker;
  generation?: Generation;
  workflows?: Workflows;
  polish?: PolishPrompt;
  playbooks?: { store: PlaybookStore; sync?: PlaybookSync };
}) {
  const hub = new EventHub(database, imports);
  return new Hono()
    .basePath("/sky-canvas/api")
    .get("/health", (c) =>
      c.json({
        status: "ok" as const,
        runtime: database.runtime,
        version: VERSION,
        build: buildInfo,
        events: { streams: hub.streams },
      }),
    )
    .route("/workflows", workflowRoutes(workflows))
    .route("/generation", generationRoutes(generation))
    .route("/", createCanvasRoutes(database))
    .route("/", createImageRoutes(database))
    .route("/", createAssetRoutes(database))
    .route("/", createImportRoutes(database))
    .route("/", createPreviewRoutes(database))
    .route("/", createArchiveRoutes(database))
    .route("/", createSettingsRoutes(database))
    .route(
      "/",
      createPlaybookRoutes(playbooks?.store ?? new PlaybookStore(database), playbooks?.sync),
    )
    .route("/", createDocumentRoutes(database))
    .route("/", createEventRoutes(hub, commands))
    .route("/", createSelectionRoutes(selections))
    .route("/", createPolishRoutes(polish))
    .route("/", createWorkbenchRoutes(commands));
}

export type AppType = ReturnType<typeof createApp>;
