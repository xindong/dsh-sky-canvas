const text = (description: string) => ({ type: "string", description });
const strings = (description: string) => ({
  type: "array",
  items: { type: "string" },
  description,
});
const edge = {
  type: "object",
  additionalProperties: false,
  properties: { from: text("上游"), to: text("下游") },
};
const links = (description: string) => ({ type: "array", items: edge, description });
const fields = {
  name: text("显示名称"),
  text: text("便签正文"),
  content: text("便签正文（同 text）"),
  prompt: text("LLM 指令"),
  outputFormat: text("text 或 json"),
  playbookIds: strings("绑定的秘籍 ID（最多 8 个）"),
  connectionId: text("生成连接 UUID"),
  model: text("模型 ID"),
  intent: text("生成描述"),
  params: { type: "object", additionalProperties: true, description: "模型的字符串选项" },
};
const steps = {
  type: "array",
  description: "框内步骤。每项提供唯一 ref 和 kind，可用 from 引用上游。",
  items: {
    type: "object",
    additionalProperties: false,
    properties: {
      ...fields,
      ref: text("本批引用名"),
      kind: { type: "string", enum: ["text", "image", "llm", "generate"] },
      from: strings("上游 ref 或节点 ID"),
      assetId: text("图片素材 ID"),
      fromNodeId: text("复制画布已有图片"),
    },
  },
};
export const flowFields = {
  op: {
    type: "string",
    enum: ["create", "edit", "save", "deploy"],
    description: "flow 操作，建框、编辑、存模板或展开",
  },
  frameId: text("创作流容器 ID"),
  flowId: text("已保存模板 ID"),
  name: text("创作流名称"),
  description: text("容器或模板说明"),
  x: { type: "number", description: "新建或展开的左上角横坐标" },
  y: { type: "number", description: "新建或展开的左上角纵坐标" },
  steps,
  addSteps: steps,
  updateSteps: {
    type: "array",
    description: "按 id 修改步骤",
    items: {
      type: "object",
      additionalProperties: false,
      properties: {
        ...fields,
        id: text("节点 ID"),
        primaryAssetId: text("设为主结果的素材 ID"),
        coverIndex: { type: "number", description: "多结果主封面下标（从 0 起）" },
      },
    },
  },
  removeNodeIds: strings("移除框内节点"),
  addConnections: links("新增数据边"),
  removeConnections: links("移除数据边"),
  relayout: { type: "boolean", description: "编辑后按依赖重新排版" },
};
