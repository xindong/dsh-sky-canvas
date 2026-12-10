import { ArrowUp, Focus, LayoutGrid, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { translate, useT } from "../../i18n/index.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { useCanvasState } from "../canvases/state.ts";
import { Chips } from "./Chips.tsx";
import { composerHints, exampleAt } from "./hints.ts";
import { Picker, useSlash } from "./Slash.tsx";
import { useComposer } from "./useComposer.ts";

const pill =
  "sky:flex sky:h-6 sky:items-center sky:gap-1 sky:rounded-md sky:border-0 sky:bg-surface/90 sky:px-2 sky:text-xs sky:text-secondary sky:shadow-sm sky:backdrop-blur-xl sky:cursor-pointer sky:hover:text-foreground sky:disabled:opacity-40 sky:disabled:cursor-default";

/** Bottom dock of the canvas: selection chips, a text box, and send into the current chat. */
export function Composer({ engine }: { engine?: ReadyBoard }) {
  const t = useT();
  const nodes = useCanvasState((state) => state.nodes);
  const c = useComposer(async () => engine?.save());
  const slash = useSlash(c.text, c.setText, c.input, c.attached, c.attach, c.busy);
  const signature = nodes.map((n) => `${n.id}:${n.type}`).join("|");
  // biome-ignore lint/correctness/useExhaustiveDependencies: hints only change with the selected node types
  const hints = useMemo(
    () =>
      composerHints(
        nodes.map((n) => n.type),
        { locale: translate("lang.code") === "en" ? "en" : "zh" },
      ),
    [signature],
  );
  const [turn, setTurn] = useState(0);
  const [focused, setFocused] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restart the rotation when the hints change
  useEffect(() => setTurn(Math.floor(Math.random() * 100)), [hints]);
  useEffect(() => {
    if (c.text || hints.examples.length < 2) return;
    const timer = setInterval(() => setTurn((n) => n + 1), 3000);
    return () => clearInterval(timer);
  }, [c.text, hints]);
  const example = c.attached.length ? undefined : exampleAt(hints, turn);
  const deselect = (id: string) =>
    engine?.board.selection.set(engine.board.selection.get().filter((x) => x !== id));
  return (
    <div className="sky:pointer-events-none sky:absolute sky:inset-x-0 sky:bottom-4 sky:z-10 sky:flex sky:justify-center sky:px-4">
      <div className="sky:pointer-events-auto sky:flex sky:w-full sky:max-w-[640px] sky:flex-col sky:gap-1.5">
        <div className="sky:flex sky:gap-1">
          <button type="button" className={pill} disabled={!engine} onClick={engine?.commands.tidy}>
            <LayoutGrid size={13} />
            {t("composer.tidy")}
          </button>
          <button type="button" className={pill} disabled={!engine} onClick={engine?.commands.fit}>
            <Focus size={13} />
            {t("composer.center")}
          </button>
        </div>
        {c.error && (
          <p role="alert" className="sky:m-0 sky:text-xs sky:text-danger">
            {c.error}
          </p>
        )}
        <div className="sky:relative sky:rounded-xl sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-md">
          <Picker slash={slash} />
          <Chips nodes={nodes} attached={c.attached} onRemoveNode={deselect} onDetach={c.detach} />
          <div className="sky:relative">
            <textarea
              ref={c.input}
              value={c.text}
              rows={3}
              readOnly={c.busy}
              aria-label={t("composer.label")}
              placeholder={
                c.attached.length ? t("composer.playbookPlaceholder") : example ? "" : hints.lead
              }
              className="sky:block sky:w-full sky:resize-none sky:border-0 sky:bg-transparent sky:px-3 sky:py-2.5 sky:text-sm sky:text-foreground sky:outline-none sky:[font:inherit] sky:placeholder:text-tertiary"
              onChange={(e) => {
                c.setText(e.target.value);
                slash.sync(e.currentTarget);
              }}
              onSelect={(e) => slash.sync(e.currentTarget)}
              onFocus={() => setFocused(true)}
              onBlur={() => {
                setFocused(false);
                setTimeout(slash.close, 120);
              }}
              onKeyDown={(e) => {
                if (slash.onKey(e) || e.nativeEvent.isComposing) return;
                if (e.key === "Tab" && !e.shiftKey && !c.text && example) {
                  e.preventDefault();
                  c.setText(example);
                } else if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void c.submit();
                }
              }}
            />
            {!c.text && example && (
              <div
                aria-hidden="true"
                className="sky:pointer-events-none sky:absolute sky:inset-x-3 sky:top-2.5 sky:flex sky:items-start sky:justify-between sky:gap-2 sky:text-sm sky:text-tertiary"
              >
                <span>
                  {hints.lead}
                  {example}…
                </span>
                {focused && (
                  <kbd
                    title={t("composer.tabHint")}
                    className="sky:rounded sky:border sky:border-border sky:px-1 sky:text-[10px]"
                  >
                    Tab
                  </kbd>
                )}
              </div>
            )}
          </div>
          <div className="sky:flex sky:items-center sky:justify-end sky:gap-2 sky:px-2 sky:pb-2">
            {c.busy && (
              <span className="sky:text-xs sky:text-secondary">{t("composer.sending")}</span>
            )}
            <button
              type="button"
              aria-label={t("composer.send")}
              disabled={!c.canSend}
              onClick={() => void c.submit()}
              className="sky:grid sky:size-7 sky:place-items-center sky:rounded-full sky:border-0 sky:bg-primary sky:text-primary-foreground sky:cursor-pointer sky:disabled:opacity-40 sky:disabled:cursor-default"
            >
              {c.busy ? (
                <LoaderCircle size={14} className="sky:animate-spin" />
              ) : (
                <ArrowUp size={14} strokeWidth={2} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
