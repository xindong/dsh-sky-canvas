import { en } from "./common.ts";
import { Select } from "./Select.tsx";

const names: Record<string, [string, string]> = {
  ratio: ["比例", "Ratio"],
  resolution: ["分辨率", "Resolution"],
  duration: ["时长", "Duration"],
  voice: ["音色 ID", "Voice ID"],
};
// Older drafts may contain free-form values. Display and submit only the current choices.
export function chosen(fields: [string, string[]][], params: Record<string, string>) {
  const result: Record<string, string> = {};
  for (const [key, values] of fields) {
    const value = params[key];
    if (value && (!values.length || (value !== "auto" && values.includes(value))))
      result[key] = value;
  }
  return result;
}

export function Options({
  options,
  params,
  change,
}: {
  options: Record<string, string[]>;
  params: Record<string, string>;
  change: (v: Record<string, string>) => void;
}) {
  const english = en();
  return Object.entries(options).map(([k, values]) => {
    const label = names[k]?.[english ? 1 : 0] ?? k;
    const text = (v: string) => {
      if (v === "auto") return label + " · " + (english ? "auto" : "自动");
      return k === "duration" ? v + (english ? "s" : " 秒") : v;
    };
    if (!values.length)
      return (
        <input
          key={k}
          aria-label={label}
          placeholder={label}
          maxLength={64}
          className="sky:h-7 sky:min-w-24 sky:flex-1 sky:rounded-md sky:border-0 sky:bg-muted sky:px-2 sky:text-xs sky:text-foreground sky:outline-none"
          value={params[k] ?? ""}
          onChange={(e) => change({ ...params, [k]: e.target.value })}
        />
      );
    return (
      <Select
        key={k}
        chip
        label={label}
        value={params[k] ?? values[0]}
        choices={values}
        names={values.map(text)}
        onChange={(next) => change({ ...params, [k]: next })}
      />
    );
  });
}
