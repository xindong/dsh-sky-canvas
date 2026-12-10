import {
  AlignCenterVertical,
  CircleOff,
  CirclePause,
  Grid3x3,
  Grip,
  LayoutGrid,
  MonitorCog,
  Mouse,
  SlidersHorizontal,
  Sparkles,
  Square,
  Touchpad,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { resolveGeneral } from "../../../shared/settings.ts";
import { pop, quick } from "../canvases/motion.ts";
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
function General() {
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
      aria-label="通用"
      className="sky:flex sky:flex-col sky:gap-5 sky:p-5 sky:overflow-y-auto"
    >
      <Item label="背景网格" hint="画布背景的参考图案">
        <Choices
          label="背景网格"
          value={current.grid}
          onChange={(grid) => void change({ grid })}
          options={[
            ["dots", "点阵", Grip],
            ["lines", "线格", Grid3x3],
            ["none", "无", Square],
          ]}
        />
      </Item>
      <Item
        label="吸附"
        hint={
          current.snap === "grid"
            ? "拖动时对齐网格"
            : current.snap === "none"
              ? "拖动时不吸附"
              : "拖动时对齐其他节点的边和中线（按住 ⌘/Ctrl 临时关闭）"
        }
      >
        <Choices
          label="吸附"
          value={current.snap}
          onChange={(snap) => void change({ snap })}
          options={[
            ["nodes", "节点", AlignCenterVertical],
            ["grid", "网格", LayoutGrid],
            ["none", "关闭", CircleOff],
          ]}
        />
      </Item>
      <Item
        label="动画"
        hint={
          current.motion === "system"
            ? "跟随系统的“减少动态效果”"
            : current.motion === "reduce"
              ? "始终减少动画"
              : "始终完整动画"
        }
      >
        <Choices
          label="动画"
          value={current.motion}
          onChange={(motion) => void change({ motion })}
          options={[
            ["system", "跟随系统", MonitorCog],
            ["full", "完整", Sparkles],
            ["reduce", "减少", CirclePause],
          ]}
        />
      </Item>
      <Item
        label="滚轮"
        hint={
          current.wheel === "mouse"
            ? "滚轮缩放，Shift+滚轮横向平移"
            : "滚动平移，捏合或 ⌘/Ctrl+滚轮缩放"
        }
      >
        <Choices
          label="滚轮"
          value={current.wheel}
          onChange={(wheel) => void change({ wheel })}
          options={[
            ["trackpad", "触控板", Touchpad],
            ["mouse", "鼠标", Mouse],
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
const closeSettings = () => useSettings.getState().setOpen(false);
export function SettingsDialog() {
  const close = closeSettings;
  const open = useSettings((state) => state.open);
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => event.key === "Escape" && closeSettings();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings"
          role="dialog"
          aria-modal="true"
          aria-label="设置"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: quick }}
          exit={{ opacity: 0, transition: quick }}
          className="sky:absolute sky:inset-0 sky:z-50 sky:grid sky:place-items-center sky:bg-platform/55"
          onPointerDown={(event) => event.target === event.currentTarget && close()}
        >
          <motion.div
            {...pop(6)}
            className="sky:flex sky:flex-col sky:w-[min(520px,calc(100%-32px))] sky:max-h-[calc(100%-48px)] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
          >
            <header className="sky:flex sky:items-center sky:gap-2 sky:h-11 sky:px-4 sky:border-b sky:border-border">
              <SlidersHorizontal size={14} />
              <span className="sky:flex-1 sky:text-[13px] sky:font-medium">设置</span>
              <button
                type="button"
                aria-label="关闭"
                title="关闭"
                onClick={close}
                className="sky:grid sky:size-7 sky:place-items-center sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-secondary sky:cursor-pointer sky:hover:bg-muted"
              >
                <X size={15} />
              </button>
            </header>
            <General />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
