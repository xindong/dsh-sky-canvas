import type { Topic } from "../../shared/events.js";

/**
 * Which product topic a table belongs to. A table missing here is a table nobody can watch,
 * so tests require every schema table to be listed (decide on purpose, even for "none").
 */
export const TABLE_TOPICS: Record<string, Topic | null> = {
  canvases: "canvases",
  canvas_documents: "document",
  canvas_images: "assets",
  asset_objects: "assets",
  asset_items: "assets",
  asset_previews: null, // Derived cache writes do not change the asset catalog.
  playbooks: "playbooks",
  playbook_cache: "playbooks",
  workflow_templates: "assets",
  workflow_runs: null, // The selected frame polls its run. Node output uses document events.
  generation_jobs: null, // History polls. Canvas and asset changes publish their own events.
  generation_providers: "settings",
  plugin_settings: "settings",
};

export function topicsOf(tables: Iterable<string>): Topic[] {
  const topics = new Set<Topic>();
  for (const table of tables) {
    const topic = TABLE_TOPICS[table];
    if (topic) topics.add(topic);
  }
  return [...topics];
}
