import { ChevronDown, ImagePlus, Plus, StickyNote, Type, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { ImageBoard } from "../images/ImageBoard.tsx";
import { useCanvases, useCreateCanvas } from "./queries.ts";
import { useCanvasState } from "./state.ts";

export function CanvasWorkspace() {
  const canvases = useCanvases();
  const create = useCreateCanvas();
  const { selectedId, select } = useCanvasState();
  const [menu, setMenu] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const items = canvases.data?.items ?? [];
  const current = items.find((item) => item.id === selectedId) ?? items[0];
  return (
    <div className="sky:absolute sky:inset-y-0 sky:left-0 sky:right-[var(--chat-width)] sky:overflow-hidden sky:[&_button]:[font:inherit] sky:[&_button]:text-inherit sky:[&_button:disabled]:opacity-30 sky:[&_button:disabled]:cursor-default sky:[&_button:focus-visible]:outline-2 sky:[&_button:focus-visible]:outline-primary sky:[&_button:focus-visible]:outline-offset-[3px]">
      <ImageBoard key={current?.id ?? "empty"} canvasId={current?.id} inputRef={input} />
      <div className="sky:pointer-events-none sky:absolute sky:inset-x-3 sky:top-3 sky:z-4">
        <nav
          className="sky:pointer-events-auto sky:absolute sky:p-0 sky:border-0 sky:bg-transparent sky:cursor-pointer sky:outline-none sky:rounded-none sky:max-[750px]:[&_button]:px-[5px] sky:max-[750px]:[&_button]:text-[11px] sky:max-[750px]:[&_button:disabled]:hidden"
          aria-label="画布工具栏"
        >
          <button
            type="button"
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            aria-label="切换画布"
          >
            <span>{current?.name ?? "无界画布"}</span>
            <ChevronDown size={12} />
          </button>
          <span className="" />
          <button type="button" disabled={!current} onClick={() => input.current?.click()}>
            <ImagePlus size={14} />
            导入
          </button>
          <button type="button" disabled title="本轮暂未接入">
            <StickyNote size={14} />
            便签
          </button>
          <button type="button" disabled title="本轮暂未接入">
            <Type size={14} />
            文本
          </button>
          <button type="button" disabled title="本轮暂未接入">
            <Upload size={14} />
            导出
          </button>
        </nav>
        {menu && (
          <div className="sky:pointer-events-auto sky:absolute sky:p-0 sky:border-0 sky:bg-transparent sky:cursor-pointer sky:outline-none sky:rounded-none">
            {items.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-current={item.id === current?.id ? "page" : undefined}
                onClick={() => {
                  select(item.id);
                  setMenu(false);
                }}
              >
                {item.name}
              </button>
            ))}
            <button
              type="button"
              disabled={create.isPending || canvases.isPending || canvases.isError}
              onClick={() => {
                create.mutate();
                setMenu(false);
              }}
            >
              <Plus size={14} />
              新建画布
            </button>
          </div>
        )}
      </div>
      {(canvases.error || create.error) && (
        <p
          className="sky:absolute sky:top-[58px] sky:left-[18px] sky:right-4 sky:z-5 sky:p-2 sky:text-xs sky:bg-surface sky:rounded-[6px]"
          role="alert"
        >
          {(canvases.error ?? create.error)?.message}
        </p>
      )}
    </div>
  );
}
