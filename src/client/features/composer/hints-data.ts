// Ported from the Cindy Composer hint tables (MIT): rotating examples per selected node group.
export type Group = "image" | "video" | "audio" | "model" | "text" | "file";
export type Pack = { examples: string[]; suggestions: string[] };
type Table = Record<Group, { one: Pack; many: Pack }>;
const pack = (examples: string, suggestions: string): Pack => ({
  examples: examples.split("|"),
  suggestions: suggestions.split("|"),
});

export const ZH: Table = {
  image: {
    one: pack("描述这张图|换成冷色调|以它为参考再生成几张", "描述这张图|提取主色调|写成生成提示词"),
    many: pack("对比这几张的差异|挑出最适合做封面的|按风格分组", "对比差异|挑出最好的|总结共同点"),
  },
  video: {
    one: pack("总结这段视频|提取关键画面|写一份分镜脚本", "总结内容|提取关键帧|写分镜脚本"),
    many: pack("对比这几段视频|按内容分组|挑出最适合开头的", "对比差异|按内容分组|总结共同点"),
  },
  audio: {
    one: pack("转写成文字|总结要点", "转写成文字|总结要点"),
    many: pack("逐条总结|对比内容", "逐条总结|对比内容"),
  },
  model: {
    one: pack("描述这个模型|给出摆放建议", "描述模型|给出摆放建议"),
    many: pack("对比这几个模型|按用途分组", "对比差异|按用途分组"),
  },
  text: {
    one: pack("总结要点|润色一下|翻译成英文|提取其中的数据", "总结要点|润色|翻译成英文"),
    many: pack("合并成一份摘要|找出它们的矛盾之处|按主题整理", "合并成摘要|找出矛盾|按主题整理"),
  },
  file: {
    one: pack("看看这个文件讲了什么|提取关键信息|总结要点", "总结内容|提取关键信息"),
    many: pack("逐个总结|对比这些文件|按主题分组", "逐个总结|对比差异|按主题分组"),
  },
};
export const EN: Table = {
  image: {
    one: pack(
      "Describe this image|Shift to a cooler palette|Generate variations from this reference",
      "Describe this image|Extract dominant colors|Write a generation prompt",
    ),
    many: pack(
      "Compare these images|Pick the best cover image|Group by visual style",
      "Compare differences|Pick the best one|Summarize common traits",
    ),
  },
  video: {
    one: pack(
      "Summarize this video|Extract key frames|Write a storyboard script",
      "Summarize content|Extract key frames|Write a storyboard",
    ),
    many: pack(
      "Compare these videos|Group by topic|Pick the strongest opener",
      "Compare differences|Group by content|Find common themes",
    ),
  },
  audio: {
    one: pack("Transcribe to text|Summarize key points", "Transcribe to text|Summarize key points"),
    many: pack("Summarize each clip|Compare these recordings", "Summarize each|Compare content"),
  },
  model: {
    one: pack(
      "Describe this 3D model|Suggest placement and lighting",
      "Describe model|Suggest placement",
    ),
    many: pack("Compare these models|Group by category", "Compare differences|Group by use case"),
  },
  text: {
    one: pack(
      "Summarize key points|Polish the writing|Translate to Chinese|Extract key figures",
      "Summarize key points|Polish|Extract data",
    ),
    many: pack(
      "Merge into one summary|Spot contradictions|Organize by theme",
      "Merge into summary|Spot contradictions|Organize by theme",
    ),
  },
  file: {
    one: pack(
      "Explain what this file covers|Extract key information|Summarize key points",
      "Summarize content|Extract key info",
    ),
    many: pack(
      "Summarize each file|Compare these files|Group by topic",
      "Summarize each|Compare differences|Group by topic",
    ),
  },
};
export const MIXED_ZH = pack(
  "整理成一份方案|找出它们之间的关联|按主题分组",
  "整理成方案|找出关联|按主题分组",
);
export const MIXED_EN = pack(
  "Turn these into a cohesive plan|Map out how they connect|Group by theme",
  "Create a plan|Find connections|Group by theme",
);
export const EMPTY_ZH = ["搭一张产品参考板", "把找到的参考图放上来对比", "为这个主题做一面灵感墙"];
export const EMPTY_EN = [
  "Build a product moodboard",
  "Lay out reference images side by side",
  "Create an inspiration wall for this topic",
];
