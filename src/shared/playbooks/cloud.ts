// Source: sky-canvas/packages/protocol/src/playbooks.ts (MIT).

import { normalizePlaybookKeywords } from "./search.js";
import {
  type CloudPlaybookBundle,
  PLAYBOOK_CLOUD_MAX_BODY_CHARS,
  PLAYBOOK_CLOUD_MAX_ITEMS,
  PLAYBOOK_CLOUD_MAX_TOTAL_CHARS,
  type PlaybookSeed,
} from "./types.js";

const CLOUD_ID_RE = /^[A-Za-z0-9_-]{2,64}$/;

/** 校验云端下发的秘籍全量包（ADR 0024）：防畸形数据或超长正文污染本地缓存与 Agent 上下文。 */
export function validateCloudPlaybookBundle(
  raw: unknown,
): { ok: true; bundle: CloudPlaybookBundle } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return { ok: false, error: "云端秘籍包格式无效" };
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1)
    return { ok: false, error: `不支持的秘籍包协议版本：${String(obj.schemaVersion)}` };
  if (!Array.isArray(obj.items) || obj.items.length === 0)
    return { ok: false, error: "云端秘籍列表为空" };
  if (obj.items.length > PLAYBOOK_CLOUD_MAX_ITEMS)
    return { ok: false, error: `云端秘籍条数超过上限（${PLAYBOOK_CLOUD_MAX_ITEMS}）` };

  const etag =
    typeof obj.etag === "string" && obj.etag.trim().length <= 128 ? obj.etag.trim() : undefined;
  const updatedAt =
    typeof obj.updatedAt === "string" && obj.updatedAt.trim().length <= 64
      ? obj.updatedAt.trim()
      : undefined;
  const seen = new Set<string>();
  const items: PlaybookSeed[] = [];
  let totalChars = 0;

  for (let i = 0; i < obj.items.length; i++) {
    const entry = obj.items[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      return { ok: false, error: `第 ${i + 1} 条秘籍不是对象` };
    const e = entry as Record<string, unknown>;
    const id = typeof e.id === "string" ? e.id.trim() : "";
    if (!CLOUD_ID_RE.test(id)) return { ok: false, error: `第 ${i + 1} 条秘籍 id 格式无效：${id}` };
    if (seen.has(id)) return { ok: false, error: `云端秘籍存在重复 id：${id}` };
    seen.add(id);

    const name = typeof e.name === "string" ? e.name.trim() : "";
    if (!name || name.length > 100) return { ok: false, error: `秘籍 ${id} 名称为空或超长` };
    const body = typeof e.body === "string" ? e.body.trim() : "";
    if (!body || body.length > PLAYBOOK_CLOUD_MAX_BODY_CHARS)
      return { ok: false, error: `秘籍 ${id} 正文为空或超过 ${PLAYBOOK_CLOUD_MAX_BODY_CHARS} 字` };
    const description = typeof e.description === "string" ? e.description.trim().slice(0, 500) : "";
    const whenToUse =
      typeof e.whenToUse === "string"
        ? e.whenToUse.trim().slice(0, 800)
        : typeof e.when_to_use === "string"
          ? e.when_to_use.trim().slice(0, 800)
          : "";
    const keywords = normalizePlaybookKeywords(
      Array.isArray(e.keywords)
        ? e.keywords.map(String)
        : typeof e.keywords === "string"
          ? e.keywords
          : [],
    )
      .slice(0, 20)
      .map((k) => k.slice(0, 40));
    const group = typeof e.group === "string" ? e.group.trim().slice(0, 60) : "";
    const locale =
      typeof e.locale === "string" && e.locale.trim() ? e.locale.trim().slice(0, 16) : "zh-CN";
    const sortOrder =
      typeof e.sortOrder === "number" && Number.isFinite(e.sortOrder)
        ? Math.trunc(e.sortOrder)
        : (i + 1) * 10;
    const itemUpdatedAt =
      typeof e.updatedAt === "string" && e.updatedAt.trim().length <= 64
        ? e.updatedAt.trim()
        : updatedAt;

    totalChars += name.length + description.length + whenToUse.length + body.length;
    if (totalChars > PLAYBOOK_CLOUD_MAX_TOTAL_CHARS)
      return { ok: false, error: "云端秘籍包总字数超过安全上限" };

    items.push({
      id,
      name,
      description,
      whenToUse,
      keywords,
      body,
      ...(group ? { group } : {}),
      locale,
      sortOrder,
      ...(itemUpdatedAt ? { updatedAt: itemUpdatedAt } : {}),
    });
  }

  return {
    ok: true,
    bundle: {
      schemaVersion: 1,
      ...(etag ? { etag } : {}),
      ...(updatedAt ? { updatedAt } : {}),
      items,
    },
  };
}
