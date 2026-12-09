// Adapted from Cindy sky-canvas/packages/preview (MIT).
import { PreviewRegistry } from "./index.ts";
import { audioWaveform } from "./renderers/audio.ts";
import { documentPages } from "./renderers/document.ts";
import { HTML_PLACEHOLDER_HEIGHT, HTML_WIDTH, htmlPages } from "./renderers/html.ts";
import { imageThumbnail } from "./renderers/image.ts";
import { modelThumbnail } from "./renderers/model.ts";
import { pdfPages } from "./renderers/pdf.ts";
import { videoPoster } from "./renderers/video.ts";

/** 画布页的预览注册表。新增格式：写一个渲染器，在这里注册一行。 */
export function createPagePreviewRegistry(): PreviewRegistry<ImageBitmap> {
  const registry = new PreviewRegistry<ImageBitmap>();
  registry.register(imageThumbnail);
  registry.register(videoPoster);
  registry.register(audioWaveform);
  registry.register(documentPages);
  registry.register(htmlPages);
  registry.register(modelThumbnail);
  registry.register(pdfPages);
  return registry;
}

export {
  type PreviewInput,
  type PreviewOutput,
  PreviewRegistry,
  type PreviewRenderer,
  previewKey,
} from "./index.ts";

export { PAGE_HEIGHT, PAGE_WIDTH } from "./renderers/document.ts";
export { disposeImageWorker } from "./renderers/image-worker.ts";
export { disposeModelRenderer } from "./renderers/model.ts";
export { disposePdfDocuments } from "./renderers/pdf.ts";
export { HTML_PLACEHOLDER_HEIGHT, HTML_WIDTH };
