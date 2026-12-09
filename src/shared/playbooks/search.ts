// Source: sky-canvas/packages/protocol/src/playbooks.ts (MIT).
import {
  PLAYBOOK_PAGE_SIZE,
  type PlaybookRecord,
  type PlaybookSearchResult,
  type PlaybookSummary,
} from "./types.js";
export function normalizePlaybookKeywords(value: string[] | string | undefined): string[] {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(/[,，、\s]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const trimmed = String(item ?? "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function playbookSummary(playbook: PlaybookRecord): PlaybookSummary {
  return {
    id: playbook.id,
    name: playbook.name,
    description: playbook.description,
    whenToUse: playbook.whenToUse,
    keywords: [...playbook.keywords],
    source: playbook.source,
    uses: playbook.uses,
    ...(playbook.group ? { group: playbook.group } : {}),
    ...(playbook.locale ? { locale: playbook.locale } : {}),
    ...(playbook.sortOrder !== undefined ? { sortOrder: playbook.sortOrder } : {}),
    ...(playbook.createdAt ? { createdAt: playbook.createdAt } : {}),
    ...(playbook.updatedAt ? { updatedAt: playbook.updatedAt } : {}),
  };
}

// ---------------- 搜索排序（只排序，不过滤） ----------------
const WEIGHTS = { keywords: 4, name: 3, whenToUse: 2, description: 1.5, body: 0.5 } as const;
const WEIGHT_SUM =
  WEIGHTS.keywords + WEIGHTS.name + WEIGHTS.whenToUse + WEIGHTS.description + WEIGHTS.body;
const plain = (s: string | undefined) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
function gramsOf(s: string | undefined): Set<string> {
  const t = plain(s);
  const out = new Set<string>();
  if (t.length === 1) out.add(t);
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}
function coverage(qg: Set<string>, text: string | undefined): number {
  if (!qg.size) return 0;
  const fg = gramsOf(text);
  let hits = 0;
  for (const g of qg) if (fg.has(g)) hits++;
  return hits / qg.size;
}

export function scorePlaybook(p: PlaybookRecord, query: string): number {
  const q = plain(query);
  const qg = gramsOf(query);
  if (!qg.size) return 0;
  const kws = p.keywords ?? [];
  const pName = plain(p.name);
  const rate = {
    keywords: kws.some((k) => plain(k).length >= 2 && q.includes(plain(k)))
      ? 1
      : coverage(qg, kws.join(" ")),
    name: pName && (q.includes(pName) || pName.includes(q)) ? 1 : coverage(qg, p.name),
    whenToUse: coverage(qg, p.whenToUse),
    description: coverage(qg, p.description),
    body: coverage(qg, p.body),
  };
  return (
    (WEIGHTS.keywords * rate.keywords +
      WEIGHTS.name * rate.name +
      WEIGHTS.whenToUse * rate.whenToUse +
      WEIGHTS.description * rate.description +
      WEIGHTS.body * rate.body) /
    WEIGHT_SUM
  );
}

/** 搜索并分页：传 query 按匹配率排序（不过滤），同分按使用次数；不传 query 保持传入顺序（「我的」在前、「内置」在后）。 */
export function searchPlaybooks(
  items: readonly PlaybookRecord[],
  query?: string,
  options: { page?: number; pageSize?: number } = {},
): PlaybookSearchResult {
  const q = String(query ?? "").trim();
  const pageSize = Math.min(
    50,
    Math.max(1, Math.floor(options.pageSize ?? PLAYBOOK_PAGE_SIZE) || PLAYBOOK_PAGE_SIZE),
  );
  const ranked = q
    ? items
        .map((p, index) => ({ p, index, score: scorePlaybook(p, q) }))
        .sort((a, b) => b.score - a.score || (b.p.uses || 0) - (a.p.uses || 0) || a.index - b.index)
    : items.map((p, index) => ({ p, index, score: 0 }));
  const total = ranked.length;
  const mineTotal = items.filter((p) => p.source === "mine").length;
  const builtinTotal = items.length - mineTotal;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(options.page ?? 1) || 1), pages);
  const slice = ranked.slice((page - 1) * pageSize, page * pageSize);
  return {
    total,
    mineTotal,
    builtinTotal,
    page,
    pages,
    pageSize,
    items: slice.map(({ p, score }) => ({
      ...playbookSummary(p),
      score: Math.round(score * 100) / 100,
    })),
  };
}
