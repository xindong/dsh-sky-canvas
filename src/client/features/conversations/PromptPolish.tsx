import type { InputState } from "@deepseek-ai/dsh-client-ui-conversation/client";
import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { WandSparkles } from "lucide-react";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { ChatOutlet } from "./outlet.ts";
import { readPlaybookQuotes } from "./playbookQuote.ts";

type Props = PropsRuntime<"conversation.input.left">;

export function PromptPolish(props: Props) {
  const outlet = useContext(ChatOutlet);
  return outlet ? <PolishControl key={props.sessionId} {...props} /> : null;
}

const button =
  "sky:rounded-md sky:border-0 sky:bg-transparent sky:px-2 sky:py-1 sky:text-xs sky:text-foreground sky:hover:bg-muted sky:disabled:opacity-40";

function PolishControl({ sessionId, useInput, inputActions }: Props) {
  const t = useT();
  const input = useInput((state: InputState) => state);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController>(null);
  const title = useId();
  const [result, setResult] = useState<{ text: string; revision: number; length: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasPlaybook, setHasPlaybook] = useState(false);
  const hasReferences = input.occurrences.length > 0 || hasPlaybook;
  const plain = input.phase === "plain" && !hasReferences;

  useLayoutEffect(() => {
    const seat = trigger.current?.closest<HTMLElement>("[data-composer-seat]");
    setHasPlaybook(!!seat && readPlaybookQuotes(seat).length > 0);
  });

  useEffect(() => () => pending.current?.abort(), []);

  function close() {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
  }

  async function polish() {
    const text = input.draft.trim();
    if (!plain || !text || pending.current) return;
    dialog.current?.showModal();
    const controller = new AbortController();
    pending.current = controller;
    setResult(undefined);
    setError("");
    setBusy(true);
    try {
      const response = await api["sky-canvas"].api.prompt.polish.$post(
        { json: { sessionId, text } },
        { init: { signal: controller.signal } },
      );
      if (controller.signal.aborted) return;
      if (response.status === 409) {
        setError(t("composer.polishNoModel"));
      } else if (!response.ok) {
        setError(t("composer.polishFailed"));
      } else {
        const data = await response.json();
        if (!controller.signal.aborted && "text" in data) {
          setResult({ text: data.text, revision: input.draftRev, length: input.draft.length });
        }
      }
    } catch {
      if (!controller.signal.aborted) setError(t("composer.polishFailed"));
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  const canApply = result && plain && result.revision === input.draftRev;
  function apply() {
    if (!result || !canApply) return;
    const applied = inputActions.insertText(result.text, {
      start: 0,
      end: result.length,
      draftRev: result.revision,
    });
    if (applied) dialog.current?.close();
    else setError(t("composer.polishDraftChanged"));
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={button}
        title={t(hasReferences ? "composer.polishReferences" : "composer.polish")}
        aria-label={t("composer.polish")}
        disabled={!plain || !input.draft.trim() || input.draft.trim().length > 12_000 || busy}
        onClick={() => void polish()}
      >
        <WandSparkles size={16} />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="sky:fixed sky:inset-0 sky:m-auto sky:w-[min(520px,calc(100%-32px))] sky:rounded-lg sky:border sky:border-border sky:bg-surface sky:p-4 sky:text-foreground sky:shadow-lg sky:backdrop:bg-black/30"
        onClose={close}
      >
        <h2 id={title} className="sky:m-0 sky:text-sm sky:font-medium">
          {t("composer.polish")}
        </h2>
        {busy && (
          <p role="status" className="sky:text-sm">
            {t("composer.polishing")}
          </p>
        )}
        {error && (
          <p role="alert" className="sky:text-sm sky:text-danger">
            {error}
          </p>
        )}
        {result && (
          <pre className="sky:max-h-[50vh] sky:overflow-auto sky:whitespace-pre-wrap sky:break-words sky:rounded-md sky:bg-muted sky:p-3 sky:font-sans sky:text-sm">
            {result.text}
          </pre>
        )}
        {result && !canApply && (
          <p role="status" className="sky:text-xs sky:text-secondary">
            {t("composer.polishDraftChanged")}
          </p>
        )}
        <div className="sky:mt-3 sky:flex sky:justify-end sky:gap-2">
          <button type="button" className={button} onClick={() => dialog.current?.close()}>
            {t("composer.polishClose")}
          </button>
          {result && (
            <button type="button" className={button} disabled={!canApply} onClick={apply}>
              {t("composer.polishApply")}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
