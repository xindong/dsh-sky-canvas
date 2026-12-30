/**
 * 统一语义短 ID 服务（来源：Cindy sky-canvas，MIT，ADR 0025）。
 *
 * 约定：
 * - 前缀全大写、短码为去混淆小写字母与数字（31 字符，去除 0/o/1/l/i），大小写天然分界，无需下划线；
 * - 节点：IMGxxxxx / VIDxxxxx / AUDxxxxx / MDLxxxxx / MDxxxxx / HTMxxxxx / DOCxxxxx / FILxxxxx / TXTxxxxx / BOXxxxxx / PRCxxxxx；
 * - 连线：LINE_<source>_<target>（如 LINE_IMGk7x2m_MDL9x4v2）；
 * - 素材：A + 类型 + 6 位短码（如 AIMGk7x2m9 / AMDL9x4v2k）；
 * - 画布：CVSxxxxxx；自建秘籍：PBxxxxxx；自建润色：PPxxxxxx（云端/内置精选继续保持 pb_c_* / pp_c_*）。
 */

export const ID_FORMAT_VERSION = 1;
export const ID_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const SHORT_CODE_CLASS = "[23456789abcdefghjkmnpqrstuvwxyz]";

export const NODE_ID_PREFIX: Readonly<Record<string, string>> = {
  image: "IMG",
  video: "VID",
  audio: "AUD",
  model: "MDL",
  markdown: "MD",
  html: "HTM",
  "text-file": "DOC",
  file: "FIL",
  text: "TXT",
  rect: "BOX",
  processing: "PRC",
  frame: "FRM",
  llm: "LLM",
};

export const ASSET_ID_PREFIX: Readonly<Record<string, string>> = {
  image: "AIMG",
  video: "AVID",
  audio: "AAUD",
  model: "AMDL",
  markdown: "AMD",
  html: "AHTM",
  "text-file": "ADOC",
  file: "AFIL",
};

const KNOWN_NODE_PREFIXES = [...new Set([...Object.values(NODE_ID_PREFIX), "NOD"])];
const KNOWN_ASSET_PREFIXES = [...new Set([...Object.values(ASSET_ID_PREFIX), "AAST"])];

const CANVAS_ID_RE = new RegExp(`^CVS${SHORT_CODE_CLASS}{6,}$`);
const PLAYBOOK_ID_RE = new RegExp(`^PB${SHORT_CODE_CLASS}{6,}$`);
const POLISH_ID_RE = new RegExp(`^PP${SHORT_CODE_CLASS}{6,}$`);
const ANY_NODE_ID_RE = new RegExp(`^(?:${KNOWN_NODE_PREFIXES.join("|")})${SHORT_CODE_CLASS}{5,}$`);
const ANY_ASSET_ID_RE = new RegExp(
  `^(?:${KNOWN_ASSET_PREFIXES.join("|")})${SHORT_CODE_CLASS}{6,}$`,
);

export type BoardIdContext =
  | { kind: "node"; nodeType: string }
  | { kind: "connection"; source: string; target: string }
  | { kind: "transaction" };

function randomShortCode(length: number): string {
  const alphabetLen = ID_ALPHABET.length; // 31
  // 248 = 31 * 8，拒绝 >= 248 保证完全均匀分布
  const limit = Math.floor(256 / alphabetLen) * alphabetLen;
  let out = "";
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const buf = new Uint8Array(length * 2);
    while (out.length < length) {
      cryptoObj.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < length; i++) {
        if (buf[i] < limit) out += ID_ALPHABET[buf[i] % alphabetLen];
      }
    }
    return out;
  }
  throw new Error("Web Crypto is required for canvas IDs");
}

function uniqueId(prefix: string, length: number, existing?: ReadonlySet<string>): string {
  for (let attempt = 0; ; attempt++) {
    const candidate = prefix + randomShortCode(length + 2 * Math.floor(attempt / 32));
    if (!existing?.has(candidate)) return candidate;
  }
}

export function nodePrefixFor(nodeType: string): string {
  return NODE_ID_PREFIX[nodeType] ?? "NOD";
}

export function assetPrefixFor(kind?: string): string {
  return (kind ? ASSET_ID_PREFIX[kind] : undefined) ?? "AAST";
}

export function createCanvasId(existing?: ReadonlySet<string>): string {
  return uniqueId("CVS", 6, existing);
}

export function createNodeId(nodeType: string, existing?: ReadonlySet<string>): string {
  return uniqueId(nodePrefixFor(nodeType), 5, existing);
}

export function createConnectionId(source: string, target: string): string {
  if (source.length <= 24 && target.length <= 24) {
    return `LINE_${source}_${target}`;
  }
  return `LINE_${randomShortCode(6)}`;
}

export function createAssetId(kind?: string, existing?: ReadonlySet<string>): string {
  return uniqueId(assetPrefixFor(kind), 6, existing);
}

export function createPlaybookId(existing?: ReadonlySet<string>): string {
  return uniqueId("PB", 6, existing);
}

export function createPolishId(existing?: ReadonlySet<string>): string {
  return uniqueId("PP", 6, existing);
}

export function createTransactionId(): string {
  return `TX${randomShortCode(8)}`;
}

export function isCurrentCanvasId(id: string): boolean {
  return CANVAS_ID_RE.test(id);
}

export function isCurrentNodeId(id: string, nodeType?: string): boolean {
  if (nodeType) {
    const prefix = nodePrefixFor(nodeType);
    return id.startsWith(prefix) && new RegExp(`^${prefix}${SHORT_CODE_CLASS}{5,}$`).test(id);
  }
  return ANY_NODE_ID_RE.test(id);
}

export function isCurrentConnectionId(id: string, source: string, target: string): boolean {
  return id === createConnectionId(source, target);
}

export function isCurrentAssetId(id: string, kind?: string): boolean {
  if (kind) {
    const prefix = assetPrefixFor(kind);
    return id.startsWith(prefix) && new RegExp(`^${prefix}${SHORT_CODE_CLASS}{6,}$`).test(id);
  }
  return ANY_ASSET_ID_RE.test(id);
}

export function isCurrentPlaybookId(id: string): boolean {
  return id.startsWith("pb_c_") || PLAYBOOK_ID_RE.test(id);
}

export function isCurrentPolishId(id: string): boolean {
  return id.startsWith("pp_c_") || POLISH_ID_RE.test(id);
}

/**
 * 供 `createBoardCore({ idFactory })` / `createPixiBoard({ core: { idFactory } })` 使用的上下文 ID 工厂。
 * 兼容新版 `pixiboardjs`（传入 BoardIdContext）与旧版无参调用。
 */
export function createBoardIdFactory(
  getExistingIds?: () => ReadonlySet<string>,
): (context?: BoardIdContext) => string {
  const issued = new Set<string>();
  return (context?: BoardIdContext) => {
    const existing = new Set([...issued, ...(getExistingIds?.() ?? [])]);
    const id = !context
      ? uniqueId("NOD", 5, existing)
      : context.kind === "node"
        ? createNodeId(context.nodeType, existing)
        : context.kind === "connection"
          ? createConnectionId(context.source, context.target)
          : uniqueId("TX", 8, existing);
    issued.add(id);
    return id;
  };
}
