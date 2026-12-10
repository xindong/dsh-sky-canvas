import { Info } from "lucide-react";
import { useState } from "react";
import { DEFAULT_PREFERENCES, type PrefsLocale } from "../../../shared/settings.ts";
import { useT } from "../../i18n/index.ts";
import { notify } from "../canvases/feedback.ts";
import { saveSend, useSettings } from "./store.ts";

const box =
  "sky:flex sky:flex-col sky:gap-1.5 sky:rounded-md sky:border sky:border-border sky:bg-transparent sky:p-2.5";
const link =
  "sky:border-0 sky:bg-transparent sky:p-0 sky:text-xs sky:text-primary sky:cursor-pointer sky:hover:underline";

function Step({
  n,
  label,
  auto,
  action,
  children,
}: {
  n: number;
  label: string;
  auto?: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <li className="sky:flex sky:gap-2.5">
      <span
        aria-hidden="true"
        className="sky:grid sky:size-5 sky:shrink-0 sky:place-items-center sky:rounded-full sky:border sky:border-border sky:text-[11px] sky:text-secondary"
      >
        {n}
      </span>
      <div className="sky:flex sky:min-w-0 sky:flex-1 sky:flex-col sky:gap-1.5">
        <div className="sky:flex sky:items-center sky:gap-2 sky:text-xs sky:font-medium">
          <span>{label}</span>
          {auto && (
            <span className="sky:rounded sky:bg-muted sky:px-1.5 sky:text-[10px] sky:font-normal sky:text-secondary">
              {t("settings.autoTag")}
            </span>
          )}
          <span className="sky:ml-auto">{action}</span>
        </div>
        {children}
      </div>
    </li>
  );
}

export function SendSection({ onDone }: { onDone: () => void }) {
  const t = useT();
  const saved = useSettings((state) => state.send);
  const locale = t("lang.code") as PrefsLocale;
  const fallback = DEFAULT_PREFERENCES[locale] ?? DEFAULT_PREFERENCES["zh-CN"];
  const initial = saved.preferences ?? fallback;
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await saveSend(draft.trim() === fallback ? null : draft.trim());
      notify(t("settings.sendSaved"));
      onDone();
    } catch (cause) {
      notify((cause as Error).message, true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <section
      role="tabpanel"
      aria-label={t("settings.tabSend")}
      className="sky:flex sky:flex-col sky:gap-4 sky:p-5 sky:overflow-y-auto"
    >
      <p className="sky:m-0 sky:flex sky:items-start sky:gap-1.5 sky:text-xs sky:text-secondary">
        <Info size={13} aria-hidden="true" className="sky:mt-0.5 sky:shrink-0" />
        {t("settings.sendTip")}
      </p>
      <ol className="sky:m-0 sky:flex sky:list-none sky:flex-col sky:gap-4 sky:p-0">
        <Step
          n={1}
          label={t("settings.stepPrefs")}
          action={
            draft !== fallback && (
              <button type="button" className={link} onClick={() => setDraft(fallback)}>
                {t("settings.resetDefault")}
              </button>
            )
          }
        >
          <label className={box}>
            <textarea
              aria-label={t("settings.stepPrefs")}
              spellCheck={false}
              rows={5}
              maxLength={4000}
              placeholder={t("settings.prefsPlaceholder")}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="sky:w-full sky:resize-y sky:border-0 sky:bg-transparent sky:text-xs sky:text-foreground sky:outline-none"
            />
            <span className="sky:text-[11px] sky:text-secondary">{t("settings.prefsHint")}</span>
          </label>
        </Step>
        <Step n={2} label={t("settings.stepChat")} auto>
          <div className={`${box} sky:opacity-70`}>
            <span className="sky:text-xs">{t("settings.exampleInput")}</span>
            <span className="sky:text-[11px] sky:text-secondary">
              {t("settings.chatSummaryHint")}
            </span>
          </div>
        </Step>
        <Step n={3} label={t("settings.stepContext")} auto>
          <div className={`${box} sky:opacity-70`}>
            <span className="sky:text-xs">{t("settings.contextSummary")}</span>
            <span className="sky:text-[11px] sky:text-secondary">{t("settings.contextHint")}</span>
          </div>
        </Step>
      </ol>
      <div className="sky:flex sky:justify-end">
        <button
          type="button"
          disabled={saving || draft === initial}
          onClick={() => void save()}
          className="sky:h-7 sky:px-3 sky:border-0 sky:rounded-[5px] sky:bg-primary sky:text-xs sky:text-white sky:cursor-pointer sky:disabled:opacity-40"
        >
          {t("settings.save")}
        </button>
      </div>
    </section>
  );
}
