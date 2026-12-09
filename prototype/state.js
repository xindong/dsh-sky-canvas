const KEY = "dsh-sky-canvas-prototype-v1";
const VERSION = 1;
const uid = (kind) =>
  `${kind}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
const time = () => new Date().toISOString();
const message = (id, role, text, extra = {}) => ({ id, role, text, ...extra });
const seed = {
  canvases: [
    {
      id: "canvas-brand",
      name: "向野而生 · 品牌探索",
      nodes: [
        {
          id: "node-alpine",
          type: "image",
          title: "山间湖泊",
          x: 270,
          y: 100,
          width: 320,
          height: 310,
          image: "./assets/alpine.jpg",
        },
        {
          id: "node-brief",
          type: "note",
          title: "项目简报",
          x: 630,
          y: 100,
          width: 240,
          height: 175,
          text: "为热爱山野的人，做一套轻盈、可靠、愿意长期使用的户外装备。",
        },
        {
          id: "node-palette",
          type: "palette",
          title: "山野配色",
          x: 630,
          y: 310,
          width: 240,
          height: 150,
          colors: ["#293D36", "#C9D1BB", "#EAE7DC", "#E49B63"],
        },
        {
          id: "node-strategy",
          type: "text",
          title: "品牌策略",
          x: 270,
          y: 460,
          width: 320,
          height: 150,
          text: "向野而生｜轻装上路，认真感受每一段山路｜自然、克制、耐用。",
        },
      ],
      camera: { x: 0, y: 0, zoom: 1 },
    },
    {
      id: "canvas-product",
      name: "产品灵感收集",
      nodes: [
        {
          id: "node-product-1",
          type: "text",
          title: "轻量化",
          x: 320,
          y: 180,
          width: 260,
          height: 150,
          text: "减少不必要的结构，让装备跟着身体一起移动。",
        },
        {
          id: "node-product-2",
          type: "text",
          title: "经久耐用",
          x: 620,
          y: 370,
          width: 260,
          height: 150,
          text: "好产品陪人走得更远，也经得起反复使用。",
        },
      ],
      camera: { x: 0, y: 0, zoom: 1 },
    },
  ],
  sessions: [
    {
      id: "session-visual",
      title: "探索户外品牌的视觉方向",
      time: time(),
      messages: [
        message("msg-v1", "user", "想要自然克制的视觉方向，怎么开始？"),
        message(
          "msg-v2",
          "assistant",
          "可以从山野的深绿与岩石灰开始，用暖色做少量提示。版面留出呼吸感，照片保留真实光线和环境细节。",
          {
            result: {
              title: "视觉方向建议",
              text: "深绿与暖色点缀；自然光照片；克制排版与充足留白。",
            },
          },
        ),
      ],
      draft: "",
      refs: [],
      pending: false,
    },
    {
      id: "session-copy",
      title: "落地页文案与结构",
      time: time(),
      messages: [
        message("msg-c1", "user", "落地页开头先讲品牌还是产品？"),
        message(
          "msg-c2",
          "assistant",
          "先用一句话说明用户能得到什么，再用场景图建立感受，随后介绍产品细节和品牌理念。",
        ),
      ],
      draft: "",
      refs: [],
      pending: false,
    },
    {
      id: "session-name",
      title: "命名与品牌故事",
      time: time(),
      messages: [
        message("msg-n1", "user", "品牌名“向野而生”可以怎么讲故事？"),
        message(
          "msg-n2",
          "assistant",
          "它讲的是回到自然、也回到自己的过程：不追求征服山野，而是在行走中重新发现日常。",
        ),
      ],
      draft: "",
      refs: [],
      pending: false,
    },
  ],
  canvasId: "canvas-brand",
  sessionId: "session-visual",
  selected: [],
  tool: "select",
  showSessions: true,
  showChat: true,
  showGrid: true,
  model: "DeepSeek Chat",
};
export const state = structuredClone(seed);
const valid = (v) =>
  v?.version === VERSION &&
  Array.isArray(v.canvases) &&
  v.canvases.length > 0 &&
  v.canvases.every((c) => typeof c.id === "string" && Array.isArray(c.nodes)) &&
  Array.isArray(v.sessions) &&
  v.sessions.length > 0 &&
  v.sessions.every(
    (s) =>
      typeof s.id === "string" &&
      Array.isArray(s.messages) &&
      typeof s.draft === "string" &&
      Array.isArray(s.refs),
  );
export function save() {
  try {
    const stored = {
      ...state,
      version: VERSION,
      selected: undefined,
      tool: undefined,
      sessions: state.sessions.map(({ pending, ...s }) => ({ ...s, pending: false })),
    };
    localStorage.setItem(KEY, JSON.stringify(stored));
    return true;
  } catch {
    return false;
  }
}
function change() {
  save();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("prototype:change"));
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!valid(saved)) return;
    Object.assign(state, saved, { selected: [], tool: "select" });
    state.sessions = state.sessions.map((s) => ({ ...s, pending: false }));
    if (!state.canvases.some((c) => c.id === state.canvasId))
      state.canvasId = state.canvases[0]?.id ?? seed.canvasId;
    if (!state.sessions.some((s) => s.id === state.sessionId))
      state.sessionId = state.sessions[0]?.id ?? seed.sessionId;
  } catch {
    /* Invalid storage leaves the seed intact. */
  }
}
load();
function uniqueName(items, requested, fallback) {
  const base = String(requested ?? "").trim() || fallback;
  const exists = (name) =>
    items.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (!exists(base)) return base;
  const root = base.replace(/\s+\d+$/u, "").trimEnd() || fallback;
  for (let n = 2; ; n += 1) if (!exists(`${root} ${n}`)) return `${root} ${n}`;
}
export function createCanvas(name) {
  const canvas = {
    id: uid("canvas"),
    name: uniqueName(state.canvases, name, "未命名画布"),
    nodes: [],
    camera: { x: 0, y: 0, zoom: 1 },
  };
  state.canvases.push(canvas);
  state.canvasId = canvas.id;
  state.selected = [];
  change();
  return canvas;
}
export function createSession(name) {
  const session = {
    id: uid("session"),
    title: uniqueName(
      state.sessions.map((s) => ({ name: s.title })),
      name,
      "新建对话",
    ),
    time: time(),
    messages: [],
    draft: "",
    refs: [],
    pending: false,
  };
  state.sessions.unshift(session);
  state.sessionId = session.id;
  change();
  return session;
}
export function addNode(kind, extra = {}) {
  const canvas = state.canvases.find((c) => c.id === state.canvasId);
  if (!canvas) return undefined;
  const [width, height] = {
    image: [280, 220],
    palette: [240, 150],
    note: [240, 170],
    text: [300, 180],
  }[kind] ?? [240, 170];
  const node = {
    ...extra,
    id: uid("node"),
    type: kind,
    title:
      extra.title ?? { note: "便签", image: "图片", palette: "配色", text: "文本" }[kind] ?? "文本",
    x: extra.x ?? 300,
    y: extra.y ?? 220,
    width: extra.width ?? width,
    height: extra.height ?? height,
  };
  canvas.nodes.push(node);
  state.selected = [node.id];
  change();
  return node;
}
export async function sendMessage(text, refs = [], playbooks = []) {
  const session = state.sessions.find((s) => s.id === state.sessionId);
  if (!session) return undefined;
  const body = String(text ?? "").trim();
  const attachments = structuredClone(refs);
  if (!body && !playbooks.length) return session.id;
  session.messages.push(
    message(uid("msg"), "user", body, {
      ...(attachments.length ? { refs: attachments } : {}),
      ...(playbooks.length ? { playbooks: structuredClone(playbooks) } : {}),
    }),
  );
  session.draft = "";
  session.refs = [];
  session.pending = true;
  session.time = time();
  const sessionId = session.id;
  change();
  await new Promise((resolve) => setTimeout(resolve, 650));
  const current = state.sessions.find((s) => s.id === sessionId);
  if (current) {
    const context = attachments.length
      ? `我会结合 ${attachments.map((r) => r.title).join("、")} 一起考虑。`
      : "";
    current.messages.push(
      message(
        uid("msg"),
        "assistant",
        `${context}${body ? `可以先把“${body}”拆成方向、依据和下一步，再逐项完善。` : "我已收到这些参考内容，可以继续补充你的目标。"}`,
        attachments.length
          ? {
              result: {
                title: "整理到画布的建议",
                text: "把核心方向做成便签，和参考素材并排比较。",
              },
            }
          : {},
      ),
    );
    current.pending = false;
    current.time = time();
  }
  change();
  return sessionId;
}
export function selectCanvas(id) {
  if (!state.canvases.some((c) => c.id === id)) return false;
  state.canvasId = id;
  state.selected = [];
  change();
  return true;
}
export function selectSession(id) {
  if (!state.sessions.some((s) => s.id === id)) return false;
  state.sessionId = id;
  change();
  return true;
}
