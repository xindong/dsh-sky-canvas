// Source: sky-canvas/packages/protocol/src/playbooks.ts (MIT).
import { FALLBACK_PLAYBOOK_SEEDS } from "./fallback.js";

type Locale = "zh-CN" | "en";
export type PlaybookSource = "builtin" | "mine";
export type PlaybookCatalogSource = "cloud" | "fallback";

export type PlaybookRecord = {
  id: string;
  name: string;
  description: string;
  whenToUse: string;
  keywords: string[];
  body: string;
  source: PlaybookSource;
  uses: number;
  group?: string;
  locale?: string;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
};

export type PlaybookSeed = {
  id: string;
  name: string;
  description: string;
  whenToUse: string;
  keywords: readonly string[];
  body: string;
  group?: string;
  locale?: string;
  sortOrder?: number;
  updatedAt?: string;
};

export type PlaybookSummary = Omit<PlaybookRecord, "body">;

export type PlaybookSearchItem = PlaybookSummary & { score: number };

export type PlaybookSearchResult = {
  total: number;
  mineTotal: number;
  builtinTotal: number;
  catalogSource?: PlaybookCatalogSource;
  syncedAt?: string;
  page: number;
  pages: number;
  pageSize: number;
  items: PlaybookSearchItem[];
};

export type PlaybookSyncResult = {
  status: "updated" | "not_modified" | "fresh" | "error";
  catalogSource: PlaybookCatalogSource;
  count: number;
  syncedAt?: string;
  message?: string;
};

export type CloudPlaybookBundle = {
  schemaVersion: 1;
  etag?: string;
  updatedAt?: string;
  items: PlaybookSeed[];
};

export type PlaybookInput = {
  name?: string;
  description?: string;
  whenToUse?: string;
  keywords?: string[] | string;
  body?: string;
};

export const PLAYBOOK_PAGE_SIZE = 20;
export const PLAYBOOK_CONTEXT_BUDGET = 8000;
export const PLAYBOOK_MAX_BATCH_IDS = 5;
export const PLAYBOOK_CLOUD_HOST = "jecy.cloud";
export const PLAYBOOK_CLOUD_URL = `https://${PLAYBOOK_CLOUD_HOST}/api/aigc-doc/bundle`;
/** 云端秘籍本地缓存有效期（24 小时）：有效期内重启或打开面板均零网络请求；用户可随时手动点刷新立即同步 */
export const PLAYBOOK_CLOUD_SYNC_TTL_MS = 24 * 60 * 60 * 1000;
export const PLAYBOOK_CLOUD_MAX_ITEMS = 500;
export const PLAYBOOK_CLOUD_MAX_BODY_CHARS = 32_000;
export const PLAYBOOK_CLOUD_MAX_TOTAL_CHARS = 2_000_000;

export const BUILTIN_PLAYBOOK_IDS: ReadonlySet<string> = new Set(
  FALLBACK_PLAYBOOK_SEEDS.map((item) => item.id),
);

export function builtinPlaybooks(
  _locale: Locale = "zh-CN",
  stats?: ReadonlyMap<string, number>,
): PlaybookRecord[] {
  return FALLBACK_PLAYBOOK_SEEDS.map((seed) => ({
    id: seed.id,
    name: seed.name,
    description: seed.description,
    whenToUse: seed.whenToUse,
    keywords: [...seed.keywords],
    body: seed.body,
    source: "builtin",
    uses: stats?.get(seed.id) ?? 0,
    ...(seed.group ? { group: seed.group } : {}),
    ...(seed.locale ? { locale: seed.locale } : {}),
    ...(seed.sortOrder !== undefined ? { sortOrder: seed.sortOrder } : {}),
    ...(seed.updatedAt ? { updatedAt: seed.updatedAt } : {}),
  }));
}
