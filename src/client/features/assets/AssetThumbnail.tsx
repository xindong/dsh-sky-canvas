import { type File, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AssetItem } from "./queries.ts";
import { loadAssetThumbnail } from "./thumbnail.ts";

const listeners = new Map<Element, (visible: boolean) => void>();
let observer: IntersectionObserver | undefined;

function observe(element: Element, onVisibility: (visible: boolean) => void) {
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
  });
  listeners.set(element, onVisibility);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    listeners.delete(element);
  };
}

export function AssetThumbnail({ asset, icon: Icon }: { asset: AssetItem; icon: typeof File }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let current: AbortController | undefined;
    let failed = false;
    const stop = observe(element, (visible) => {
      if (!visible) {
        current?.abort();
        current = undefined;
        element.width = 1;
        element.height = 1;
        setReady(false);
        return;
      }
      if (failed || current) return;
      const controller = new AbortController();
      const { signal } = controller;
      current = controller;
      void loadAssetThumbnail(asset, signal)
        .then(async (blob) => {
          if (signal.aborted) return;
          if (!blob) {
            failed = true;
            return;
          }
          const bitmap = await createImageBitmap(blob);
          try {
            if (signal.aborted) return;
            const context = element.getContext("2d");
            if (!context) return;
            element.width = bitmap.width;
            element.height = bitmap.height;
            context.drawImage(bitmap, 0, 0);
            setReady(true);
          } finally {
            bitmap.close();
          }
        })
        .catch(() => {
          if (!signal.aborted) failed = true;
        });
    });
    return () => {
      current?.abort();
      stop();
    };
  }, [asset]);
  return (
    <>
      {!ready && (
        <span className="sky:absolute sky:inset-0 sky:grid sky:place-items-center sky:text-secondary">
          <Icon size={22} strokeWidth={1.5} />
        </span>
      )}
      <canvas
        ref={canvas}
        width={1}
        height={1}
        className={`sky:absolute sky:inset-0 sky:size-full sky:object-cover ${ready ? "sky:opacity-100" : "sky:opacity-0"}`}
      />
      {ready && asset.kind === "video" && (
        <span className="sky:absolute sky:top-1/2 sky:left-1/2 sky:grid sky:size-[26px] sky:-translate-1/2 sky:place-items-center sky:rounded-full sky:bg-foreground/55 sky:text-background">
          <Play size={11} fill="currentColor" />
        </span>
      )}
    </>
  );
}
