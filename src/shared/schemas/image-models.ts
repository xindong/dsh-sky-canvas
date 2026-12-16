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
export function modelLabel(id: string) {
  return id === nano ? "Google Nano Banana 2.1" : id === seed ? "Seedream 5.5" : id;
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
