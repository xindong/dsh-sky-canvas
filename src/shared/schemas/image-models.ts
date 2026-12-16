// Native IDs for generateContent and Ark images/generations. Catalog aliases never go on the wire.
export const nano = "gemini-nano-banana-2.1";
export const seed = "doubao-seedream-5-5-261028";
const aliases = new Map([
  ["google/" + nano, nano],
  ["gemini-nano-banana-2-1", nano],
  ["GEMINI_NANO_BANANA_2_1", nano],
  ["bytedance-seed/seedream-5-5", seed],
  ["Seedream_5_5", seed],
  ["seedream-5-5", seed],
  ["image.seedream-5-5", seed],
]);
export function nativeId(raw: string) {
  const id = raw.trim().replace(/^models\//, "");
  return aliases.get(id) ?? id;
}
// Display names match Cindy sky-canvas modelOptions (MIT). Retired ids stay for old history.
const names: Record<string, string> = {
  "gpt-image-1": "GPT Image 1",
  "gpt-image-1.5": "GPT Image 1.5",
  "gpt-image-2.6-flare": "GPT 2.6 Flare",
  "gpt-image-2.6-sunburst": "GPT 2.6 Sunburst",
  "gemini-3.1-flash-image": "Gemini 3.1 Flash",
  "gemini-3-pro-image": "Gemini 3 Pro",
  [nano]: "Nano Banana 2.1",
  [seed]: "Seedream 5.5",
  "doubao-seedream-5-0-pro-260628": "Seedream 5.0 Pro",
  "doubao-seedance-2-5-260628": "Seedance 2.5",
  eleven_v4: "Eleven v4",
};
export function modelLabel(id: string) {
  return names[id] ?? id;
}
export const nanoControls = {
  aspectRatio: [
    "1:1",
    "2:3",
    "3:2",
    "3:4",
    "4:3",
    "9:16",
    "16:9",
    "21:9",
    "5:4",
    "4:5",
    "1:4",
    "4:1",
    "1:8",
    "8:1",
  ],
  imageSize: ["1K", "2K", "4K"],
};
