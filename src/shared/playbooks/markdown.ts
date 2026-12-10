// Source: sky-canvas/packages/protocol/src/playbooks.ts Markdown import/export (MIT).
import { normalizePlaybookKeywords } from "./search.js";
import type { PlaybookInput, PlaybookRecord } from "./types.js";

function yamlScalar(value: string): string {
  const clean = value.replace(/\r?\n/g, " ").trim();
  if (!clean) return '""';
  if (/^[\s-?:,[\]{}#&*!|>'"%@`]|[:#]\s|\s$/.test(clean)) return JSON.stringify(clean);
  return clean;
}

function unquoteYaml(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

export function playbookToMarkdown(
  p: Pick<PlaybookRecord, "name" | "description" | "whenToUse" | "keywords" | "body">,
): string {
  const lines = ["---", `name: ${yamlScalar(p.name)}`];
  if (p.description?.trim()) lines.push(`description: ${yamlScalar(p.description)}`);
  if (p.whenToUse?.trim()) lines.push(`when_to_use: ${yamlScalar(p.whenToUse)}`);
  if (p.keywords?.length) lines.push(`keywords: ${yamlScalar(p.keywords.join(", "))}`);
  lines.push("---", "", (p.body ?? "").trimEnd());
  return `${lines.join("\n")}\n`;
}

/** 解析 Markdown（支持标准 YAML frontmatter：引号、行内数组、多行列表、块文本，兼容 SKILL.md） */
export function playbookFromMarkdown(
  text: string,
  fileName = "",
): Required<Omit<PlaybookInput, "keywords">> & { keywords: string[] } {
  const normalized = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n");
  const match = /^---\s*\n([\s\S]*?)\n---(?:\s*\n|$)([\s\S]*)$/.exec(normalized);
  const head: Record<string, string | string[]> = {};
  let body = normalized.trim();
  if (match) {
    body = match[2].trim();
    const lines = match[1].split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
      if (!kv) continue;
      const key = kv[1].trim();
      const rest = kv[2].trim();
      if (rest === "|" || rest === ">" || rest === "|-" || rest === ">-") {
        const block: string[] = [];
        while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || !lines[i + 1].trim())) {
          i++;
          block.push(lines[i].replace(/^\s{2}/, ""));
        }
        head[key] = (rest.startsWith(">") ? block.join(" ") : block.join("\n")).trim();
      } else if (!rest) {
        const arr: string[] = [];
        while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) {
          i++;
          arr.push(unquoteYaml(lines[i].replace(/^\s*-\s+/, "")));
        }
        if (arr.length) head[key] = arr;
      } else if (rest.startsWith("[") && rest.endsWith("]")) {
        head[key] = rest
          .slice(1, -1)
          .split(",")
          .map((s) => unquoteYaml(s))
          .filter(Boolean);
      } else {
        head[key] = unquoteYaml(rest);
      }
    }
  }
  const str = (k: string) => {
    const v = head[k];
    return Array.isArray(v) ? v.join(" ") : String(v ?? "").trim();
  };
  const kwRaw = head.keywords ?? head.tags;
  const fallbackName = fileName.replace(/\.(md|markdown)$/i, "").trim() || "未命名";
  return {
    name: str("name") || str("title") || fallbackName,
    description: str("description"),
    whenToUse: str("when_to_use") || str("whenToUse"),
    keywords: normalizePlaybookKeywords(kwRaw),
    body,
  };
}
