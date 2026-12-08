import { fileURLToPath } from "node:url";
import { createDatabase } from "./db/index.js";
import { createApp } from "./index.js";

const database = await createDatabase(fileURLToPath(new URL("../../data/app.db", import.meta.url)));
if (import.meta.hot) import.meta.hot.dispose(() => database.close());
export default createApp({ database });
