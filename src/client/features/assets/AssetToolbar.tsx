import { Library, Search, Upload, X } from "lucide-react";
import { iconButton } from "./styles.ts";

export type Tab = "all" | "used" | "unused";
const tabs: Array<[Tab, string]> = [
  ["all", "全部"],
  ["used", "使用中"],
  ["unused", "未使用"],
];
const bytes = (n: number) =>
  n > 1 << 30
    ? `${(n / (1 << 30)).toFixed(1)} GB`
    : n > 1 << 20
      ? `${(n / (1 << 20)).toFixed(1)} MB`
      : `${Math.ceil(n / 1024)} KB`;
export function AssetToolbar({
  count,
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
  totalBytes: number;
  busy: boolean;
  tab: Tab;
  text: string;
  onTab: (tab: Tab) => void;
  onText: (text: string) => void;
  onImport: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <header className="sky:flex sky:items-center sky:gap-2 sky:h-11 sky:px-3 sky:border-b sky:border-border">
        <Library size={14} />
        <span className="sky:text-[13px] sky:font-medium">素材</span>
        <span className="sky:flex-1 sky:text-xs sky:text-secondary">
          {count} 个 · {bytes(totalBytes)}
        </span>
        <button type="button" className={iconButton} disabled={busy} onClick={() => onImport()}>
          <Upload size={13} />
          导入
        </button>
        <button
          type="button"
          aria-label="关闭"
          title="关闭"
          className={`${iconButton} sky:w-7 sky:justify-center sky:p-0`}
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </header>
      <div className="sky:flex sky:items-center sky:gap-2 sky:px-3 sky:py-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => onTab(id)}
            className={`${iconButton} sky:aria-pressed:bg-muted sky:aria-pressed:font-medium`}
          >
            {label}
          </button>
        ))}
        <label className="sky:ml-auto sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:px-2 sky:rounded-[5px] sky:border sky:border-border sky:text-secondary">
          <Search size={13} />
          <input
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder="搜索素材"
            aria-label="搜索素材"
            className="sky:w-36 sky:bg-transparent sky:border-0 sky:outline-none sky:text-xs sky:text-foreground"
          />
        </label>
      </div>
    </>
  );
}
