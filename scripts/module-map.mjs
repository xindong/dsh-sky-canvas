import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, posix } from "node:path";

const usage = "node scripts/module-map.mjs [--peer <仓库根目录>] (--check | <ID 或本地相对路径>)";
const modes = {
  reuse: "仅审阅本地白名单中的函数，核实授权、依赖和样例后再移植。",
  adapt: "先分离宿主依赖并验证纯逻辑，不能直接复制。",
  interface: "仅对照职责与接口，保留各端实现。",
  local: "各端独立维护，禁止跨端复制。",
  exclusive: "单端能力，缺项端不创建占位实现。",
};
const idPattern = /^(?!00)\d{2}$/;
const flows = new Map([
  ["56", "创作流编辑与模板"],
  ["57", "创作流编译与执行"],
]);
const mapPath = "docs/module-map.json";

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

function nonempty(s) {
  return typeof s === "string" && s.trim() && !/\p{Cc}/u.test(s);
}

// Use repository spelling even on case-insensitive volumes. Never follow a link
// supplied by a map, including its docs directory and the map file itself.
function checkPath(root, file, allowNew = false, directories = new Map()) {
  requireThat(nonempty(file), "路径必须是非空字符串");
  const parts = file.split("/");
  for (const part of parts) {
    requireThat(
      part &&
        part === part.trim() &&
        !part.startsWith(".") &&
        !/[\\:]/.test(part) &&
        !/^(node_modules|dist|data|build)$/i.test(part),
      `不安全的仓库路径：${file}`,
    );
  }
  let current = root;
  for (const [index, part] of parts.entries()) {
    const path = join(current, part);
    if (!directories.has(current)) directories.set(current, new Set(readdirSync(current)));
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat && allowNew) return;
    requireThat(stat && directories.get(current).has(part), `文件不存在或大小写不符：${file}`);
    requireThat(
      index === parts.length - 1 ? stat.isFile() : stat.isDirectory(),
      `路径不是普通文件或含符号链接：${file}`,
    );
    current = path;
  }
}

export function load(root, project) {
  checkPath(root, mapPath);
  let data;
  try {
    data = JSON.parse(readFileSync(join(root, mapPath), "utf8"));
  } catch {
    throw new Error(`${project} 无法读取 ${mapPath}，请检查 JSON`);
  }
  requireThat(
    data?.schemaVersion === 1 && data.project === project && Array.isArray(data.modules),
    `需要 ${project} 的 v1 模块表`,
  );
  const byId = new Map();
  const directories = new Map();
  for (const entry of data.modules) {
    const { id, name, paths, mode, notes, targetSuffix, copyAllowlist } = entry ?? {};
    requireThat(typeof id === "string" && idPattern.test(id) && !byId.has(id), "ID 非法或重复");
    requireThat(
      nonempty(name) && nonempty(notes) && typeof mode === "string" && Object.hasOwn(modes, mode),
      `${id} 名称、说明或分类无效`,
    );
    requireThat(
      Array.isArray(paths) && new Set(paths).size === paths.length,
      `${id} 路径无效或行内重复`,
    );
    requireThat(paths.length || mode === "exclusive", `${id} 只有单端能力允许缺项，必须说明原因`);
    for (const path of paths) checkPath(root, path, false, directories);
    if (flows.has(id)) {
      requireThat(
        name === flows.get(id) && (mode === "interface" || (id === "56" && mode === "exclusive")),
        id + " 创作流职责或分类错误",
      );
      requireThat(
        Array.isArray(copyAllowlist) && copyAllowlist.length === 0,
        id + " 创作流禁止直接复制",
      );
      const missing = project === "dsh-sky-canvas" && mode === "exclusive";
      requireThat(missing === (paths.length === 0), id + " 创作流实现路径与分类不符");
    }
    if (project === "dsh-sky-canvas") {
      requireThat(
        paths.length ? paths.includes(targetSuffix) : targetSuffix === null,
        `${id} 目标必须属于本行`,
      );
      requireThat(
        Array.isArray(copyAllowlist) &&
          (mode === "reuse" ? copyAllowlist.length > 0 : !copyAllowlist.length) &&
          new Set(copyAllowlist).size === copyAllowlist.length &&
          copyAllowlist.every((s) => typeof s === "string" && /^[A-Za-z_$][\w$]*$/.test(s)),
        `${id} 复制白名单无效`,
      );
    }
    byId.set(id, entry);
  }
  for (let n = 1; n <= 62; n++) {
    const id = String(n).padStart(2, "0");
    requireThat(byId.has(id), `缺少基线模块 ${id}`);
  }
  return byId;
}

export function pair(local, peer) {
  for (const id of new Set([...local.keys(), ...peer.keys()])) {
    const a = local.get(id),
      b = peer.get(id);
    requireThat(
      a &&
        b &&
        (a.mode === b.mode || (id === "56" && a.mode === "interface" && b.mode === "exclusive")) &&
        a.name === b.name,
      `${id} 双端 ID、名称或分类不一致`,
    );
    if (id === "57")
      requireThat(
        [a, b].every(
          (row) => row.mode === "interface" && row.paths.length && row.copyAllowlist?.length === 0,
        ),
        "57 只允许接口对照",
      );
    if (a.mode === "exclusive") {
      requireThat(
        Boolean(a.paths.length) !== Boolean(b.paths.length),
        `${id} 单端模块应恰有一端缺项`,
      );
    }
  }
}

function checkCoverage(root, entries) {
  const mapped = new Set(entries.flatMap((entry) => entry.paths));
  const missing = [];
  function visit(dir) {
    for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${item.name}`;
      if (item.isDirectory()) visit(path);
      else if (!mapped.has(path)) missing.push(path);
    }
  }
  requireThat(lstatSync(join(root, "src")).isDirectory(), "无效的 src 根目录");
  visit("src");
  requireThat(!missing.length, `请补充模块路径，或用相对路径查找候选：${missing.join(", ")}`);
}

function lookup(root, entries, peer, query) {
  const byId = idPattern.test(query);
  if (!byId) checkPath(root, query, true);
  const exact = entries.filter((m) => (byId ? m.id === query : m.paths.includes(query)));
  if (!exact.length) {
    const nearby = byId
      ? []
      : entries.filter((m) => m.paths.some((p) => posix.dirname(p) === posix.dirname(query)));
    console.log("未映射，请人工核对职责并更新 docs/module-map.json。");
    for (const m of nearby) {
      const dirs = new Set(peer?.get(m.id).paths.map((p) => posix.dirname(p)));
      console.log(
        `同目录候选 ${m.id} ${m.name}，对端仅供参考：${[...dirs].join(", ") || "待确认"}`,
      );
    }
    process.exitCode = 2;
    return;
  }
  for (const m of exact) {
    console.log(`${m.id} ${m.name} [${m.mode}]\n本端：${m.paths.join(", ") || "缺项"}`);
    console.log(
      `本地目标：${m.targetSuffix ?? "无"}，可审阅函数：${m.copyAllowlist.join(", ") || "无"}`,
    );
    console.log(m.notes, modes[m.mode]);
    if (peer) {
      const other = peer.get(m.id);
      if (flows.has(m.id))
        console.log(
          `${m.mode === other.mode ? "双方一致" : "过渡中"} · DSH ${m.mode} / 对端 ${other.mode} · 禁止直接复制`,
        );
      console.log(`对端：${other.paths.join(", ") || "缺项"}\n对端说明：${other.notes}`);
    }
  }
}

function main(args) {
  const index = args.indexOf("--peer");
  let peerRoot;
  if (index !== -1) {
    const [, dir] = args.splice(index, 2);
    requireThat(dir && !dir.startsWith("--"), usage);
    peerRoot = realpathSync(dir);
  }
  const [query] = args;
  requireThat(args.length === 1 && (query === "--check" || !query.startsWith("-")), usage);
  const root = realpathSync(join(import.meta.dirname, ".."));
  const local = load(root, "dsh-sky-canvas");
  const peer = peerRoot && load(peerRoot, "sky-canvas");
  if (peer) pair(local, peer);
  const entries = [...local.values()];
  if (query !== "--check") return lookup(root, entries, peer, query);
  checkCoverage(root, entries);
  console.log(`已校验 ${entries.length} 个模块、全部本地 src 文件${peer ? "及双端映射" : ""}。`);
}

if (import.meta.main)
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
