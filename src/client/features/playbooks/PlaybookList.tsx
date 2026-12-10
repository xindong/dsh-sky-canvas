import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useT } from "../../i18n/index.ts";
import type { PlaybookItem } from "./queries.ts";

export function PlaybookList({
  items,
  selectedId,
  query,
  page,
  pages,
  onQuery,
  onPage,
  onSelect,
}: {
  items: PlaybookItem[];
  selectedId?: string;
  query: string;
  page: number;
  pages: number;
  onQuery: (query: string) => void;
  onPage: (page: number) => void;
  onSelect: (id: string) => void;
}) {
  const t = useT();
  const step =
    "sky:grid sky:size-6 sky:place-items-center sky:border-0 sky:rounded sky:bg-transparent sky:text-foreground sky:cursor-pointer sky:hover:bg-muted sky:disabled:opacity-30";
  return (
    <aside className="sky:flex sky:w-60 sky:shrink-0 sky:flex-col sky:border-r sky:border-border">
      <label className="sky:m-2 sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:px-2 sky:rounded-[5px] sky:border sky:border-border sky:text-secondary">
        <Search size={13} />
        <input
          value={query}
          placeholder={t("pb.search")}
          aria-label={t("pb.search")}
          onChange={(e) => onQuery(e.target.value)}
          className="sky:min-w-0 sky:flex-1 sky:bg-transparent sky:border-0 sky:outline-none sky:text-xs sky:text-foreground"
        />
      </label>
      <ul className="sky:m-0 sky:flex-1 sky:min-h-0 sky:list-none sky:overflow-y-auto sky:p-1">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={item.id === selectedId}
              onClick={() => onSelect(item.id)}
              className="sky:flex sky:w-full sky:flex-col sky:gap-0.5 sky:px-2 sky:py-1.5 sky:text-left sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:cursor-pointer sky:hover:bg-muted sky:aria-[current=true]:bg-muted"
            >
              <span className="sky:truncate sky:text-xs sky:text-foreground">
                {item.source === "mine" ? "★ " : ""}
                {item.name}
              </span>
              <span className="sky:truncate sky:text-[11px] sky:text-secondary">
                {item.description}
              </span>
            </button>
          </li>
        ))}
        {items.length === 0 && (
          <li className="sky:p-4 sky:text-center sky:text-xs sky:text-secondary">
            {t("pb.noMatch")}
          </li>
        )}
      </ul>
      <div className="sky:flex sky:items-center sky:justify-between sky:px-2 sky:py-1.5 sky:border-t sky:border-border sky:text-[11px] sky:text-secondary">
        <button
          type="button"
          aria-label={t("pb.prev")}
          className={step}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft size={14} />
        </button>
        {page} / {pages}
        <button
          type="button"
          aria-label={t("pb.next")}
          className={step}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </aside>
  );
}
