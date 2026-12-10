import {
  AlignCenterVertical,
  CircleOff,
  CirclePause,
  Grid3x3,
  Grip,
  LayoutGrid,
  MonitorCog,
  Mouse,
  Sparkles,
  Square,
  Touchpad,
} from "lucide-react";
import { useState } from "react";
import { resolveGeneral } from "../../../shared/settings.ts";
import { useT } from "../../i18n/index.ts";
import { saveGeneral, useSettings } from "./store.ts";

type Choice<T> = [value: T, text: string, icon: typeof Grip];
function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<Choice<T>>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset
      aria-label={label}
      className="sky:grid sky:gap-2 sky:m-0 sky:p-0 sky:border-0 sky:min-w-0"
      style={{ gridTemplateColumns: `repeat(${Math.max(3, options.length)}, minmax(0, 1fr))` }}
    >
      {options.map(([id, text, Icon]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className="sky:flex sky:items-center sky:justify-center sky:gap-1.5 sky:h-9 sky:px-2 sky:rounded-md sky:border sky:border-border sky:bg-transparent sky:text-xs sky:text-secondary sky:cursor-pointer sky:transition-colors sky:duration-160 sky:hover:bg-muted sky:aria-pressed:border-primary sky:aria-pressed:bg-muted sky:aria-pressed:text-foreground"
        >
          <Icon size={14} aria-hidden />
          {text}
        </button>
      ))}
    </fieldset>
  );
}
function Item({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="sky:flex sky:flex-col sky:gap-1.5">
      <span className="sky:text-[13px] sky:font-medium sky:text-foreground">{label}</span>
      <span className="sky:text-xs sky:text-secondary">{hint}</span>
      {children}
    </div>
  );
}
export function General() {
  const t = useT();
  const saved = useSettings((state) => state.general);
  const [error, setError] = useState("");
  const current = resolveGeneral(saved);
  const change = (patch: Parameters<typeof saveGeneral>[0]) =>
    saveGeneral(patch).then(
      () => setError(""),
      (cause) => setError(String(cause.message ?? cause)),
    );
  return (
    <section
      role="tabpanel"
      aria-label={t("settings.general")}
      className="sky:flex sky:flex-col sky:gap-5 sky:p-5 sky:overflow-y-auto"
    >
      <Item label={t("settings.grid")} hint={t("settings.gridHint")}>
        <Choices
          label={t("settings.grid")}
          value={current.grid}
          onChange={(grid) => void change({ grid })}
          options={[
            ["dots", t("settings.gridDots"), Grip],
            ["lines", t("settings.gridLines"), Grid3x3],
            ["none", t("settings.none"), Square],
          ]}
        />
      </Item>
      <Item
        label={t("settings.snap")}
        hint={
          current.snap === "grid"
            ? t("settings.snapHintGrid")
            : current.snap === "none"
              ? t("settings.snapHintOff")
              : t("settings.snapHintNodes")
        }
      >
        <Choices
          label={t("settings.snap")}
          value={current.snap}
          onChange={(snap) => void change({ snap })}
          options={[
            ["nodes", t("settings.snapNodes"), AlignCenterVertical],
            ["grid", t("settings.snapGrid"), LayoutGrid],
            ["none", t("settings.snapOff"), CircleOff],
          ]}
        />
      </Item>
      <Item
        label={t("settings.motion")}
        hint={
          current.motion === "system"
            ? t("settings.motionHintSystem")
            : current.motion === "reduce"
              ? t("settings.motionHintReduce")
              : t("settings.motionHintFull")
        }
      >
        <Choices
          label={t("settings.motion")}
          value={current.motion}
          onChange={(motion) => void change({ motion })}
          options={[
            ["system", t("settings.motionSystem"), MonitorCog],
            ["full", t("settings.motionFull"), Sparkles],
            ["reduce", t("settings.motionReduce"), CirclePause],
          ]}
        />
      </Item>
      <Item
        label={t("settings.wheel")}
        hint={
          current.wheel === "mouse" ? t("settings.wheelHintMouse") : t("settings.wheelHintTrackpad")
        }
      >
        <Choices
          label={t("settings.wheel")}
          value={current.wheel}
          onChange={(wheel) => void change({ wheel })}
          options={[
            ["trackpad", t("settings.wheelTrackpad"), Touchpad],
            ["mouse", t("settings.wheelMouse"), Mouse],
          ]}
        />
      </Item>
      {error && (
        <p role="alert" className="sky:text-xs sky:text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
