import { LoaderCircle, Pause, Play } from "lucide-react";
import { useT } from "../../../i18n/index.ts";
import { actionButton, progressStyle } from "./action-style.ts";
import type { InlinePlayback } from "./InlinePlayback.ts";
import { formatTime } from "./media-utils.ts";

export function PlaybackActions({
  playback,
  nodeId,
  loading,
  playing,
  current,
  duration,
}: {
  playback: InlinePlayback;
  nodeId: string;
  loading: boolean;
  playing: boolean;
  current: number;
  duration: number;
}) {
  const t = useT();
  const fill = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;
  return (
    <div className="sky:flex sky:items-center sky:gap-px">
      <button
        type="button"
        className={actionButton}
        title={t("media.play")}
        aria-label={t("media.play")}
        disabled={loading}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => playback.toggle(nodeId)}
      >
        {loading ? (
          <LoaderCircle size={14} className="sky:animate-spin" />
        ) : playing ? (
          <Pause size={14} />
        ) : (
          <Play size={14} />
        )}
      </button>
      <input
        type="range"
        min={0}
        max={1000}
        aria-label={t("media.progress")}
        className={progressStyle}
        value={Math.round(fill * 10)}
        style={{
          backgroundImage: `linear-gradient(to right, var(--dsw-alias-button-info-fill) ${fill}%, var(--dsw-alias-border-l2) ${fill}%)`,
          backgroundSize: "100% 3px",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "center",
        }}
        onChange={(event) => playback.seek(nodeId, Number(event.currentTarget.value) / 1000)}
      />
      <span className="sky:shrink-0 sky:min-w-[58px] sky:pr-[6px] sky:text-tertiary sky:text-[11px] sky:tabular-nums sky:leading-none sky:whitespace-nowrap">
        {formatTime(current)} / {formatTime(duration)}
      </span>
    </div>
  );
}
