import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { useArchiveActions } from "../archives/useArchiveActions.tsx";
import { pop } from "./motion.ts";
import { useCanvases, useCreateCanvas } from "./queries.ts";
import { useCanvasState } from "./state.ts";

const button =
  "sky:flex sky:items-center sky:gap-2 sky:h-[30px] sky:border-0 sky:bg-transparent sky:cursor-pointer sky:text-xs sky:text-foreground sky:rounded-[5px] sky:hover:bg-muted";
export function CanvasMenu({
  save,
  exportPng,
}: {
  save?: () => Promise<void>;
  exportPng?: (name: string) => Promise<{ filename: string; selectedOnly: boolean }>;
}) {
  const t = useT();
  const query = useCanvases(),
    create = useCreateCanvas(),
    queries = useQueryClient();
  const { selectedId, select } = useCanvasState();
  const items = query.data?.items ?? [];
  const current = items.find((item) => item.id === selectedId) ?? items[0];
  const [open, setOpen] = useState(false),
    [renaming, setRenaming] = useState<string>(),
    [confirm, setConfirm] = useState<string>();
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const archive = useArchiveActions(current, save, () => setOpen(false), exportPng);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const change = async (id: string, name?: string) => {
    try {
      const route = api["sky-canvas"].api.canvases[":id"];
      const result =
        name === undefined
          ? await route.$delete({ param: { id } })
          : await route.$patch({ param: { id }, json: { name } });
      if (!result.ok) throw new Error(t("menu.updateFailed"));
      await queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] });
    } catch (cause) {
      setError(String(cause));
    }
  };
  return (
    <div ref={root} className="sky:relative sky:min-w-14">
      <button
        type="button"
        className={`${button} sky:max-w-42 sky:px-2`}
        onClick={() => setOpen(!open)}
        aria-label={t("menu.switch")}
        aria-expanded={open}
      >
        <span className="sky:truncate sky:max-w-35">{current?.name ?? t("menu.untitled")}</span>
        <ChevronDown size={12} className={open ? "sky:rotate-180" : ""} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            {...pop()}
            className="sky:absolute sky:left-[-4px] sky:top-[calc(100%+8px)] sky:z-20 sky:w-64 sky:p-[3px] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg sky:backdrop-blur-xl"
          >
            <div className="sky:max-h-[min(60vh,320px)] sky:overflow-y-auto">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="sky:group sky:flex sky:items-center sky:rounded-[5px] sky:hover:bg-muted"
                >
                  {renaming === item.id ? (
                    <form
                      className="sky:flex sky:min-w-0 sky:flex-1"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const data = new FormData(event.currentTarget);
                        setRenaming(undefined);
                        void change(item.id, String(data.get("name")));
                      }}
                    >
                      <input
                        name="name"
                        aria-label={t("menu.name")}
                        defaultValue={item.name}
                        maxLength={60}
                        className="sky:min-w-0 sky:flex-1 sky:h-[30px] sky:bg-transparent sky:text-foreground sky:border sky:border-border sky:rounded"
                      />
                      <button type="submit" className={button} aria-label={t("menu.saveName")}>
                        <Check size={14} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`${button} sky:min-w-0 sky:flex-1 sky:px-2`}
                        onClick={() => {
                          select(item.id);
                          setOpen(false);
                        }}
                      >
                        <Check
                          size={12}
                          className={current?.id === item.id ? "" : "sky:invisible"}
                        />
                        <span className="sky:truncate">{item.name}</span>
                      </button>
                      <button
                        type="button"
                        title={t("menu.rename")}
                        className={`${button} sky:w-6 sky:justify-center sky:opacity-0 sky:group-hover:opacity-100 sky:focus:opacity-100 sky:pointer-coarse:opacity-100`}
                        onClick={() => setRenaming(item.id)}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        title={confirm === item.id ? t("menu.deleteConfirm") : t("menu.delete")}
                        className={`${button} sky:w-6 sky:justify-center sky:opacity-0 sky:group-hover:opacity-100 sky:focus:opacity-100 ${confirm === item.id ? "sky:opacity-100 sky:text-red-500" : ""}`}
                        onClick={() => {
                          if (confirm === item.id) {
                            setConfirm(undefined);
                            void change(item.id);
                          } else setConfirm(item.id);
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="sky:border-t sky:border-border sky:my-[3px]" />
            <button
              type="button"
              className={`${button} sky:w-full sky:px-2`}
              disabled={create.isPending}
              onClick={() => {
                create.mutate();
                setOpen(false);
              }}
            >
              <Plus size={14} />
              {t("menu.create")}
            </button>
            {archive.controls}
            {(error || query.error || create.error) && (
              <div role="alert" className="sky:p-2 sky:text-xs">
                {error || query.error?.message || create.error?.message}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {archive.input}
    </div>
  );
}
