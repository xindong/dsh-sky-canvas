import { type RefObject, useRef } from "react";
import { IMAGE_MIME_TYPES } from "../../../shared/schemas/image.schema.ts";
import { useCanvasState } from "../canvases/state.ts";
import { type CanvasImage, useImages, useImportImages } from "./queries.ts";

const INITIAL_PAN = { x: 40, y: 80 };

export function ImageBoard({
  canvasId,
  inputRef,
}: {
  canvasId?: string;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const images = useImages(canvasId);
  const upload = useImportImages(canvasId);
  const selection = useCanvasState((state) => state.images);
  const pan = useCanvasState((state) =>
    canvasId ? (state.panByCanvas[canvasId] ?? INITIAL_PAN) : INITIAL_PAN,
  );
  const setPan = (value: { x: number; y: number }) => {
    if (canvasId) useCanvasState.getState().setPan(canvasId, value);
  };
  const drag = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const selected = new Set(selection.map((item) => item.id));
  function choose(image: CanvasImage, multiple: boolean) {
    const store = useCanvasState.getState();
    if (multiple && selected.has(image.id)) store.deselect(image.id);
    else store.selectImages(multiple ? [...selection, image] : [image]);
  }
  return (
    <div
      className="sky:absolute sky:inset-0 sky:touch-none sky:overflow-hidden"
      role="application"
      onKeyDown={(event) => {
        if (event.key === "Escape") useCanvasState.getState().selectImages([]);
      }}
      aria-label="图片画布"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (canvasId) upload.mutate(Array.from(event.dataTransfer.files));
      }}
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget || event.button !== 0) return;
        useCanvasState.getState().selectImages([]);
        drag.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag.current)
          setPan({
            x: drag.current.originX + event.clientX - drag.current.x,
            y: drag.current.originY + event.clientY - drag.current.y,
          });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_MIME_TYPES.join(",")}
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) upload.mutate(files);
        }}
      />
      {(images.data?.items ?? []).map((image) => (
        <button
          key={image.id}
          type="button"
          className="sky:absolute sky:p-0 sky:border-0 sky:bg-transparent sky:cursor-pointer sky:outline-none sky:rounded-none sky:aria-pressed:outline-[1.5px] sky:aria-pressed:outline-solid sky:aria-pressed:outline-primary sky:aria-pressed:outline-offset-[3px]"
          aria-label={image.name}
          aria-pressed={selected.has(image.id)}
          onClick={(event) => choose(image, event.shiftKey || event.metaKey || event.ctrlKey)}
          style={{
            left: image.x + pan.x,
            top: image.y + pan.y,
            width: image.width,
            height: image.height,
          }}
        >
          <span className="sky:absolute sky:bottom-[calc(100%+8px)] sky:left-0 sky:max-w-full sky:truncate sky:text-[11px] sky:text-secondary">
            {image.name}
          </span>
          <img
            className="sky:block sky:size-full sky:object-contain sky:pointer-events-none"
            src={image.url}
            alt={image.name}
            draggable={false}
          />
        </button>
      ))}
      {!images.isPending && !images.isError && (images.data?.items.length ?? 0) === 0 && (
        <div className="sky:pointer-events-none sky:absolute sky:top-[43%] sky:left-[18px] sky:right-5 sky:text-center sky:text-tertiary sky:text-xs sky:max-[750px]:top-[52%]">
          {canvasId ? "拖入图片，或从顶部导入" : "从顶部新建画布"}
        </div>
      )}
      {(upload.isPending || (images.isPending && !!canvasId)) && (
        <p
          className="sky:absolute sky:top-[58px] sky:left-[18px] sky:right-4 sky:z-5 sky:p-2 sky:text-xs sky:bg-surface sky:rounded-[6px]"
          role="status"
        >
          {upload.isPending ? "正在导入图片…" : "正在读取…"}
        </p>
      )}
      {(upload.error || images.error) && (
        <p
          className="sky:absolute sky:top-[58px] sky:left-[18px] sky:right-4 sky:z-5 sky:p-2 sky:text-xs sky:bg-surface sky:rounded-[6px]"
          role="alert"
        >
          {(upload.error ?? images.error)?.message}
        </p>
      )}
    </div>
  );
}
