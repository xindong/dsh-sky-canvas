import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { createDatabase } from "./db/index.js";
import { createDevRoutes } from "./dev/routes.js";
import { ImportTracker } from "./features/canvases/importing.js";
import { SelectionRegistry } from "./features/conversations/selection.js";
import { WorkbenchCommands } from "./features/workbench/commands.js";
import { createApp } from "./index.js";

// Dev host: the real app plus /dev routes that stand in for the DSH Agent.
const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const database = await createDatabase(root("data/app.db"));
if (import.meta.hot) import.meta.hot.dispose(() => database.close());
const selections = new SelectionRegistry();
const imports = new ImportTracker();
const commands = new WorkbenchCommands();
export default new Hono()
  .route(
    "/",
    createDevRoutes({ database, selections, exportDir: root("data/exports"), imports, commands }),
  )
  .route("/", createApp({ database, selections, imports, commands }));
