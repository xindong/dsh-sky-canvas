import { Check, CircleDashed, Layers, Search, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import { useT } from "../../i18n/index.ts";
import { iconButton, primaryAssetButton } from "./styles.ts";

export type Tab = "all" | "used" | "unused";
const tabs = [
  ["all", "assets.tabAll"],
  ["used", "assets.tabUsed"],
  ["unused", "assets.tabUnused"],
] as const;
const bytes = (n: number) =>
  n > 1 << 30
    ? `${(n / (1 << 30)).toFixed(1)} GB`
    : n > 1 << 20
      ? `${(n / (1 << 20)).toFixed(1)} MB`
      : `${Math.ceil(n / 1024)} KB`;
export function AssetToolbar({
  count,
  usedCount,
  totalBytes,
  busy,
  tab,
  text,
  onTab,
  onText,
  onImport,
  onClose,
}: {
  count: number;
  usedCount: number;
  totalBytes: number;
  busy: boolean;
  tab: Tab;
  text: string;
  onTab: (tab: Tab) => void;
  onText: (text: string) => void;
  onImport: () => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <>
      <header className="sky:flex sky:items-center sky:gap-2 sky:h-11 sky:shrink-0 sky:px-3.5 sky:border-b sky:border-border">
        <span className="sky:text-[13px] sky:font-medium">{t("assets.title")}</span>
        <span className="sky:flex-1 sky:text-xs sky:text-secondary">
          {t("assets.summary", { count, size: bytes(totalBytes) })}
        </span>
        <button
          type="button"
          aria-label={t("common.close")}
          title={t("common.close")}
          className={`${iconButton} sky:w-7 sky:justify-center sky:p-0`}
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </header>
      <div className="sky:flex sky:items-center sky:gap-2 sky:px-3.5 sky:pt-2.5 sky:pb-1.5">
        <div className="sky:flex sky:shrink-0 sky:gap-0.5 sky:rounded-lg sky:bg-muted sky:p-0.5">
          {tabs.map(([id, labelKey], index) => {
            const Icon = [Layers, Check, CircleDashed][index];
            const total = [count, usedCount, count - usedCount][index];
            return (
              <button
                key={id}
                type="button"
                title={t(labelKey)}
                aria-label={t(labelKey)}
                aria-pressed={tab === id}
                onClick={() => onTab(id)}
                className="sky:relative sky:flex sky:h-6 sky:cursor-pointer sky:items-center sky:gap-[5px] sky:whitespace-nowrap sky:rounded-md sky:border-0 sky:bg-transparent sky:px-2.5 sky:text-secondary sky:aria-pressed:text-foreground sky:@max-[520px]:px-2"
              >
                {tab === id && (
                  <motion.span
                    layoutId="asset-tab"
                    className="sky:absolute sky:inset-0 sky:rounded-md sky:bg-surface sky:shadow-sm"
                    transition={{ type: "spring", stiffness: 520, damping: 38 }}
                  />
                )}
                <Icon size={14} className="sky:relative sky:hidden sky:@max-[520px]:block" />
                <span className="sky:relative sky:text-xs sky:@max-[520px]:hidden">
                  {t(labelKey)}
                </span>
                <span className="sky:relative sky:text-xs sky:text-secondary sky:tabular-nums sky:@max-[520px]:hidden">
                  {total}
                </span>
              </button>
            );
          })}
        </div>
        <label className="sky:flex sky:min-w-0 sky:flex-1 sky:items-center sky:gap-1.5 sky:h-7 sky:px-2 sky:rounded-[5px] sky:border sky:border-border sky:text-secondary sky:focus-within:border-primary">
          <Search size={14} className="sky:shrink-0" />
          <input
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder={t("assets.search")}
            aria-label={t("assets.search")}
            className="sky:w-full sky:min-w-0 sky:bg-transparent sky:border-0 sky:outline-none sky:text-xs sky:text-foreground"
          />
        </label>
        <button
          type="button"
          title={t("assets.import")}
          aria-label={t("assets.import")}
          className={`${primaryAssetButton} sky:shrink-0 sky:@max-[600px]:w-7 sky:@max-[600px]:justify-center sky:@max-[600px]:p-0`}
          disabled={busy}
          onClick={onImport}
        >
          <Upload size={14} />
          <span className="sky:whitespace-nowrap sky:text-xs sky:@max-[600px]:hidden">
            {t("assets.import")}
          </span>
        </button>
      </div>
    </>
  );
}
