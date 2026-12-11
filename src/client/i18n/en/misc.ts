import type { misc as zh } from "../zh/misc.ts";

export const misc: Record<keyof typeof zh, string> = {
  "media.actions": "Selection actions",
  "media.download": "Download",
  "media.downloadTitle": "Download original",
  "media.downloadFailed": "Download failed: {error}",
  "media.pages": "Document pages",
  "media.play": "Play / pause",
  "media.progress": "Playback progress",
  "host.failed": "Sky Canvas failed to load: {error}",
  "host.retry": "Retry",
  "host.workbench": "Sky Canvas workbench",
  "host.chat": "Chat history",
  "host.resizeChat": "Resize chat panel",
  "host.notReady": "The canvas is not ready",
  "host.standalone": "Open Sky Canvas from the DSH sidebar to use native conversations.",
  "host.selectionFailed": "Could not sync the canvas selection; select the nodes again",
  "image.pickCanvas": "Select a canvas first",
  "image.loadFailed": "Could not load the canvas image",
  "image.unsupported": "Only PNG, JPEG, WebP and GIF up to 20 MiB are supported",
  "preview.missingAsset": "The asset does not exist",
};
