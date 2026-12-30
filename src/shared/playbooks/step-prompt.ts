// Source: Cindy sky-canvas apps/brain/src/generation/playbookFusion.ts (MIT), adapted to step prompt budget.
import type { PlaybookRecord } from "./types.js";

export function cleanPlaybookIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = String(item ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Prepends attached playbook guidance while guaranteeing the combined prompt stays within `maxChars`
 * (DSH generationSchema enforces prompt <= 8000 chars). User / upstream `baseText` always wins budget.
 */
export function composeStepPrompt(
  playbooks: readonly Pick<PlaybookRecord, "name" | "body">[],
  baseText: string,
  maxChars = 7900,
): string {
  if (!playbooks.length) return baseText;
  const trimmedBase = baseText.trim();
  const budget = maxChars - (trimmedBase ? trimmedBase.length + 2 : 0);
  if (budget < 80) return baseText;
  const active = playbooks.filter((p) => p.body.trim().length > 0);
  if (!active.length) return trimmedBase;
  const perItem = Math.max(160, Math.floor(budget / active.length));
  const blocks: string[] = [];
  let used = 0;
  for (const p of active) {
    const header = `【秘籍：${p.name}】\n`;
    const room = budget - used - header.length - (blocks.length ? 2 : 0);
    if (room < 40) break;
    const raw = p.body.trim();
    const limit = Math.min(perItem, room);
    const body = raw.length > limit ? `${raw.slice(0, Math.max(1, limit - 1))}…` : raw;
    const block = `${header}${body}`;
    blocks.push(block);
    used += block.length + (blocks.length > 1 ? 2 : 0);
  }
  if (!blocks.length) return trimmedBase;
  return [blocks.join("\n\n"), trimmedBase].filter(Boolean).join("\n\n");
}
