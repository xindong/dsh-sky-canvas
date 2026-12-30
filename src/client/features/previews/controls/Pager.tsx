import { ChevronLeft, ChevronRight } from "lucide-react";
import { actionButton } from "./action-style.ts";

export function Pager({
  label,
  prev,
  next,
  page,
  count,
  cover,
  onStep,
}: {
  label: string;
  prev: string;
  next: string;
  page: number;
  count: number;
  cover?: boolean;
  onStep: (page: number) => void;
}) {
  return (
    <fieldset
      aria-label={label}
      data-cover-pager={cover ? "true" : undefined}
      className="sky:flex sky:items-center sky:gap-px sky:pl-[2px] sky:ml-[2px] sky:border-0 sky:border-l sky:border-solid sky:border-border sky:m-0 sky:py-0 sky:pr-0"
    >
      <button
        type="button"
        className={actionButton}
        title={prev}
        aria-label={prev}
        disabled={page <= 1}
        onClick={() => onStep(page - 1)}
      >
        <ChevronLeft size={14} />
      </button>
      <span className="sky:min-w-10 sky:text-center sky:text-secondary sky:text-xs sky:tabular-nums sky:whitespace-nowrap">
        {page} / {count}
      </span>
      <button
        type="button"
        className={actionButton}
        title={next}
        aria-label={next}
        disabled={page >= count}
        onClick={() => onStep(page + 1)}
      >
        <ChevronRight size={14} />
      </button>
    </fieldset>
  );
}
