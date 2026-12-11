import { Check, Infinity as InfinityIcon, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { useT } from "../../i18n/index.ts";
import { useFeedback } from "./feedback.ts";
import { quick } from "./motion.ts";

/** Cindy status card / top toast, with DSH semantic colors. No extra canvas actions. */
export function Feedback() {
  const t = useT();
  const { operation, notice } = useFeedback();
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => {
      if (useFeedback.getState().notice?.id === notice.id)
        useFeedback.setState({ notice: undefined });
    }, 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <>
      {operation && (
        <div
          className="sky:absolute sky:inset-0 sky:z-40 sky:grid sky:place-items-center sky:pr-[var(--chat-width)] sky:bg-platform/55 sky:cursor-progress"
          aria-busy="true"
          aria-live="polite"
          onPointerDown={(event) => event.preventDefault()}
          onWheel={(event) => event.preventDefault()}
        >
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
            className="sky:relative sky:w-80 sky:max-w-[calc(100%-40px)] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface/90 sky:px-[18px] sky:py-[15px] sky:shadow-lg sky:backdrop-blur-xl"
          >
            {[
              "sky:left-[-4px] sky:top-[-4px] sky:border-l sky:border-t",
              "sky:right-[-4px] sky:top-[-4px] sky:border-r sky:border-t",
              "sky:left-[-4px] sky:bottom-[-4px] sky:border-l sky:border-b",
              "sky:right-[-4px] sky:bottom-[-4px] sky:border-r sky:border-b",
            ].map((corner) => (
              <span
                key={corner}
                aria-hidden
                className={`sky:absolute sky:size-[11px] sky:border-primary ${corner}`}
              />
            ))}
            <div className="sky:flex sky:items-center sky:gap-[14px]">
              <InfinityIcon size={28} className="sky:shrink-0 sky:text-primary" />
              <div className="sky:min-w-0">
                <div className="sky:truncate sky:text-[13px] sky:font-medium sky:tracking-wide">
                  {operation.title}
                </div>
                <div className="sky:mt-[3px] sky:truncate sky:text-xs sky:text-secondary">
                  {operation.subtitle}
                </div>
              </div>
            </div>
            <div
              role="progressbar"
              aria-label={operation.title}
              aria-valuemin={operation.progress === undefined ? undefined : 0}
              aria-valuemax={operation.progress === undefined ? undefined : 1}
              aria-valuenow={operation.progress}
              className="sky:relative sky:mt-[11px] sky:h-1 sky:overflow-hidden sky:rounded-full sky:bg-muted"
            >
              {operation.progress === undefined ? (
                <motion.i
                  className="sky:absolute sky:inset-y-0 sky:left-0 sky:w-[38%] sky:rounded-full sky:bg-primary"
                  animate={{ x: ["0%", "163%", "0%"] }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                />
              ) : (
                <motion.i
                  className="sky:absolute sky:inset-y-0 sky:left-0 sky:w-full sky:origin-left sky:rounded-full sky:bg-primary"
                  animate={{ scaleX: Math.min(1, Math.max(0.04, operation.progress)) }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice.id}
            role={notice.error ? "alert" : "status"}
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={quick}
            className="sky:absolute sky:top-14 sky:left-[calc((100%-var(--chat-width))/2)] sky:z-50 sky:flex sky:max-w-[calc(100%-var(--chat-width)-32px)] sky:-translate-x-1/2 sky:items-center sky:gap-3 sky:overflow-hidden sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface/95 sky:p-3 sky:shadow-lg sky:backdrop-blur-xl"
          >
            <span className="sky:absolute sky:inset-y-0 sky:left-0 sky:w-[3px] sky:bg-primary" />
            <span className="sky:grid sky:size-7 sky:shrink-0 sky:place-items-center sky:rounded-full sky:border-[1.5px] sky:border-dashed sky:border-primary/55 sky:text-primary">
              {notice.error ? <TriangleAlert size={16} /> : <Check size={16} />}
            </span>
            <span className="sky:min-w-0 sky:wrap-anywhere sky:text-[13px] sky:font-medium">
              {notice.title}
            </span>
            <button
              type="button"
              aria-label={t("feedback.close")}
              onClick={() => useFeedback.setState({ notice: undefined })}
              className="sky:grid sky:size-6 sky:shrink-0 sky:place-items-center sky:border-0 sky:bg-transparent sky:text-secondary sky:cursor-pointer"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
