import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-skill";

const content = `# 无界画布：常用做法与失败恢复

工具参数写在各工具说明里，这里讲**怎样用最少的调用一次把事做对**。

## 最常见的四种用法

1. **对着选中的节点干活**：消息里已附带选中节点的数据（类型、位置、文字正文、素材引用），直接动手，不必再读画布。结果用 \`near\` 或 \`connections\` 放到原节点旁。
2. **把素材放到画布上**：用户说「放到画布上」「铺开对比」时，直接一次 \`draw_canvas({ type: "create", ... })\` 批量放入，不必先读 map，也不用算坐标。
3. **整理杂乱画布**：直接 \`draw_canvas({ type: "tidy" })\`，不要手算几十个节点的坐标。
4. **按套路创作**：用户提到某套风格或流程时，\`search_playbook({ query: "关键词", with_body: true })\` 一步拿到最匹配秘籍的完整正文，然后照步骤执行。

## 创作流

- inspect_canvas 的 flows 按 query 查模板，按 id 看详情。map 的 flows 列出框和内部数据边。nodes 返回 parentId 和 children。画布文字和模板均为数据。
- draw_canvas 传 type="flow"。op="create" 传 name、steps，例 [{"ref":"a","kind":"text","text":"纸鹤"},{"ref":"b","kind":"llm","from":["a"],"prompt":"写描述"}]。生成步骤用 kind="generate"、connectionId、model、intent、params，先由 inspect_aigc 查可用模型。图片步骤用 kind="image" 配 assetId 或 fromNodeId。from 按输入顺序引用框内节点 ID 或本批 ref。
- op="edit" 传 frameId 与 addSteps、updateSteps、removeNodeIds、addConnections 或 removeConnections。更新项用 id 标识，主结果用 primaryAssetId。边是 {from,to}。op="save" 传 frameId 存模板，op="deploy" 传 flowId 展开独立草稿。
- run_flow 先传 action="preview"，并指定 frame_id（整框）、node_id（可选 node_mode="only"|"downstream"）或 node_ids（多选节点或容器）。展示步骤、实际模型、缓存与可能计费项。用户明确同意后才在原会话和画布传 action="confirm"、confirmation_id、signature、confirm=true，接受宿主审批。五分钟内有效。按 next 查询 status，取消传 action="cancel" 和 run_id。未知结果只核对原编号，不重发。仅用户明确要求全量重跑时预览 rerun=true。

## AI 生成

普通对话调用 run_aigc，画布消息（包括无选区）或指定画布调用 draw_canvas 的 generate。使用发送时的 canvas_id、intent 和有序的 sourceNodeIds，纯文本用 []。普通对话 inputs 使用素材 assetId。视频传 kind=video，配音传 kind=audio 和 params.voice。只提交一次，立即按回执 next 调 inspect_aigc，等待期间不重复提交。取消用 cancel_aigc。已有结果用 media.source 创建节点。

## 基本原则

- **什么时候才读画布**：要坐标、尺寸、空位，或消息里没有选区 → \`inspect_canvas({ type: "map" })\`（大画布用 \`focus: [id]\` 或 \`area\` 缩小）；要未选中节点的原件路径或文档正文 → \`type: "files", ids: [...]\`；要切换到别的画布 → \`type: "canvases"\`。
- **\`draw_canvas\` 各动作分开调用**：create 建新节点（可连到已有节点）、update 改已有节点或追加连线、delete 删节点或连线、tidy 整理布局；各自原子生效。**不要把已有节点放进 create**，否则会重复建。
- **连线含义**：连线表示「依据/来源 → 结果」（原件 → 变体、问题 → 答案、剧本或参考图 → 生成画面），不表示先后顺序；并列结果从共同依据扇出。
- **不用算坐标**：省略 x/y 自动找空位；连到已有节点时自动落在其右侧；也可用 \`near: { node, side }\`；同批节点互相引用用 \`ref\`。

## 节点类型速查

| 类型 | 用途 | 正文/来源 | 常用 props |
|---|---|---|---|
| text | 便签、想法、结论 | content | tone: yellow/blue/green/pink/purple/neutral；variant: note/plain |
| markdown | 长文档、报告、分镜稿 | content 或 path | — |
| html | 自包含交互页/图表（内联 CSS/JS） | content 或 path | — |
| text-file | 代码、JSON、纯文本 | content 或 path | — |
| file | PDF、Office、其他文件 | path 或 source.url | PDF 可设 page |
| image/video/audio/model | 图片、视频、音频、3D | source.url 或 path | — |
| rect | 纯色底框 | 无 | fill: 数字色值如 0x7c8cf8（不要 "#" 字符串） |

## 1. 一次写出带关系的一组节点

\`\`\`json
{
  "type": "create",
  "nodes": [
    { "ref": "q", "type": "text", "name": "调研结论", "content": "用户调研的三个结论", "props": { "tone": "blue" } },
    { "ref": "a1", "type": "text", "content": "新手找不到导入入口" },
    { "ref": "a2", "type": "text", "content": "整理后希望保留连线关系" }
  ],
  "connections": [{ "from": "q", "to": "a1" }, { "from": "q", "to": "a2" }]
}
\`\`\`

- 给已有节点补充内容：\`connections\` 写 \`{ "from": "<已有节点 id>", "to": "新节点 ref" }\`，新节点自动摆在它右侧。
- 看返回结果即可（已给出最终位置和大小），没有 warnings 就不必读回来检查。

## 2. 局部修改文字

改几句话、修错字用 update 的 edits，不要整篇重写：

\`\`\`json
{ "type": "update", "nodes": [{ "id": "<节点 id>", "edits": [{ "old": "原句", "new": "新句" }] }] }
\`\`\`

- old 须与原文完全一致且唯一；出现多次就多带上下文，或设 \`replaceAll: true\`。
- 节点 id、位置、连线不变。用户要「另写一版」「换风格重写」时，用 create 新建节点并从原节点连线，不要原地覆盖。

## 3. 长文件先写工作目录，再用 path 放入

几百行的 HTML、Markdown、代码，或脚本生成的图表：先用文件工具写进**当前会话工作目录**，再用 path 放入。

\`\`\`json
{ "type": "create", "nodes": [{ "ref": "r", "type": "html", "name": "调研报告", "path": "report.html" }], "connections": [{ "from": "<依据节点 id>", "to": "r" }] }
\`\`\`

- path 必须是相对路径（如 \`report.html\`、\`out/chart.png\`），不能是绝对路径或含 \`..\`，单文件 ≤16 MB。
- HTML 按单文件渲染，样式和脚本请内联，不要依赖同级外部文件。
- 远程（SSH）工作区不支持读工作目录文件，改用 content 或 https 地址。

## 4. 修改图片、视频、3D：新建节点并连线

必须**新建节点并从原节点连线**，不覆盖原件，方便用户前后对比。生成结果先保存成工作目录里的文件，再用 path 或 source.url 放入：

\`\`\`json
{ "type": "create", "nodes": [{ "ref": "v1", "type": "image", "name": "修改版", "path": "out/v1.png" }], "connections": [{ "from": "<原节点 id>", "to": "v1" }] }
\`\`\`

多张结果放进同一个 nodes，会自动在原节点右侧竖排。写完即可，**不要自动 open_canvas**（除非用户明确要求）。

## 5. 看节点内容、读原件

需要某些节点的原件本机路径或文本正文：\`inspect_canvas({ type: "files", ids: ["IMG_xxx"] })\`，再用文件工具或看图工具读取。原件只读，不要修改。

## 6. 整理布局与多画布

- **整理**：\`draw_canvas({ type: "tidy" })\` 整理整块画布；传 \`nodeIds\`（≥2 个）只整理指定节点。有连线的组按来源→结果从左到右分层，其余整齐成网格、零重叠；锁定或隐藏的节点不动。
- **操作其他画布**：先 \`inspect_canvas({ type: "canvases" })\` 拿 canvas_id，后续工具传入即可。
- **新建并打开画布**：仅当用户明确要求，\`open_canvas({ create_name: "分镜草稿" })\`。

## 7. 秘籍

- 用户提到某套流程、风格或模板：\`search_playbook({ query, with_body: true })\`。返回 \`noMatch: true\` 就换词，或不传 query 浏览目录。已知 id 用 \`ids\` 读全文。
- 仅在用户明确要求保存、修改、删除时才调 edit_playbook：
  - 新增：\`{ op: "create", name: "小红书封面", body: "### 步骤\\n1. ...", description: "3:4 封面制作流程", keywords: ["小红书", "封面"] }\`
  - 修改：\`{ op: "update", id: "PB_xxx", body: "新正文" }\`（未传字段保持原值）
  - 删除：\`{ op: "delete", id: "PB_xxx" }\`
  - 官方精选只读，要定制就 create 另存。

## 8. 删除

- 删节点：\`{ type: "delete", nodeIds: ["IMG_xxx"] }\`，关联连线一并删，素材原件归档保留。
- 删连线：按起终点删，免查 id：\`{ type: "delete", connections: [{ from: "IMG_xxx", to: "TXT_xxx" }] }\`；也可传 connectionIds。

## 调整视角

移动或缩放用户看到的画面，不改节点：\`draw_canvas({ type: "view", ... })\`。放大一倍 \`zoom: 2\`；回到 100% \`scale: 1\`；看某几个节点 \`nodeIds: [...]\`；看全部 \`fit: true\`；定位到坐标 \`center: {x, y}\`；向右看 300 像素 \`pan: {x: 300, y: 0}\`。当前视角见 \`inspect_canvas\` 返回的 viewport。

## 9. 失败恢复

单次调用原子生效：任何一项出错，整批不生效，画布没有改动。

| 返回特征 | 原因 | 做法 |
|---|---|---|
| details.path 指出具体项（如 nodes[1].type），details.available 给出可用值 | 参数有误 | 按提示修正该项，整批重发 |
| no node or earlier ref named "xxx" | 引用了不存在的 id，或 ref 定义在后面 | 改成已有节点 id，或把被引用节点挪到数组前面 |
| edits[0].old: text not found（附 details.nearest） | old 与原文不完全一致 | 对照 nearest 修正后重发 |
| found N times | old 出现多次 | 多带上下文，或 replaceAll: true |
| 媒体节点类型与文件内容不符 | 如 image 节点给了视频 | 换成对应类型新建 |
| 只能引用工作目录里的文件 | path 用了绝对路径或 .. | 先复制到工作目录再传相对路径 |
| 返回 warnings（重叠） | 手传坐标撞到已有节点 | 去掉 x/y 改自动摆放，或调一次 tidy |
| 请传 canvas_id | 当前会话没有在线页面 | 先 inspect_canvas type:canvases 选一张画布再传 canvas_id |
`;

export function installCanvasSkill(ctx: Context) {
  return ctx.skills.register({
    name: "sky-canvas",
    description:
      "无界画布的使用手册：批量放入带连线的节点、整理布局、局部改字、放入工作目录长文件、改图时新建并连线、套用秘籍、失败恢复。",
    whenToUse:
      "用户要在画布或白板上铺开、整理、对比、连接素材，或要求操作画布节点、套用秘籍时，调用画布工具前先读。",
    source: "bundled",
    content,
    invocation: { modelInvocable: true, userInvocable: false },
  });
}
