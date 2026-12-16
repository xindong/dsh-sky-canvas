import { SlidersHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { useT } from "../../i18n/index.ts";
import { pop, quick } from "../canvases/motion.ts";
import { en, useGeneration } from "../generation/common.ts";
import { History } from "../generation/History.tsx";
import { Providers } from "../generation/Providers.tsx";
import { General } from "./GeneralSection.tsx";
import { SendSection } from "./SendSection.tsx";
import { useSettings } from "./store.ts";

const closeSettings = () => useSettings.getState().setOpen(false);
export function SettingsDialog() {
  const t = useT();
  const close = closeSettings;
  const open = useSettings((state) => state.open);
  const tab = useGeneration((s) => s.tab);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => event.key === "Escape" && closeSettings();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings"
          role="dialog"
          aria-modal="true"
          aria-label={t("settings.title")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: quick }}
          exit={{ opacity: 0, transition: quick }}
          className="sky:absolute sky:inset-0 sky:z-50 sky:grid sky:grid-cols-[minmax(0,1fr)] sky:grid-rows-[minmax(0,1fr)] sky:place-items-center sky:bg-platform/55 sky:pr-[var(--chat-width)]"
          onPointerDown={(event) => event.target === event.currentTarget && close()}
        >
          <motion.div
            {...pop(6)}
            className="sky:flex sky:flex-col sky:w-[min(560px,calc(100%-32px))] sky:h-[min(560px,calc(100%-32px))] sky:min-h-0 sky:overflow-hidden sky:rounded-xl sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
          >
            <header className="sky:flex sky:items-center sky:gap-2 sky:h-12 sky:shrink-0 sky:px-5">
              <SlidersHorizontal size={14} />
              <span className="sky:flex-1 sky:text-[13px] sky:font-medium">
                {t("settings.title")}
              </span>
              <button
                type="button"
                aria-label={t("common.close")}
                title={t("common.close")}
                onClick={close}
                className="sky:grid sky:size-7 sky:place-items-center sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-secondary sky:cursor-pointer sky:hover:bg-muted"
              >
                <X size={15} />
              </button>
            </header>
            <div
              role="tablist"
              className="sky:flex sky:shrink-0 sky:gap-1 sky:px-5 sky:border-b sky:border-border sky:overflow-x-auto"
            >
              {(["general", "send", "providers", "history"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => useGeneration.setState({ tab: id })}
                  className="sky:h-9 sky:shrink-0 sky:px-2.5 sky:border-0 sky:border-b-2 sky:border-transparent sky:bg-transparent sky:text-xs sky:text-secondary sky:cursor-pointer sky:hover:text-foreground sky:aria-selected:border-primary sky:aria-selected:text-primary sky:aria-selected:font-medium"
                >
                  {id === "providers"
                    ? en()
                      ? "AIGC Providers"
                      : "AIGC 供应商"
                    : id === "history"
                      ? en()
                        ? "History"
                        : "生成记录"
                      : t(id === "general" ? "settings.tabGeneral" : "settings.tabSend")}
                </button>
              ))}
            </div>
            {tab === "providers" ? (
              <Providers />
            ) : tab === "history" ? (
              <History />
            ) : tab === "general" ? (
              <General />
            ) : (
              <SendSection onDone={close} />
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
