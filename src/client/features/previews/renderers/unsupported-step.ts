/** Cindy excludes STEP/VRML. Do not resolve the optional WASM engine or fetch a CDN. */
export default function unsupportedStep(): never {
  throw new Error("STEP 不在支持的预览格式内");
}
