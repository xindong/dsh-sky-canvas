import { en } from "./common.ts";
import { Select } from "./Select.tsx";

const names: Record<string, string> = {
  duration: "时长（秒）",
  ratio: "比例",
  aspectRatio: "画幅",
  size: "尺寸",
  imageSize: "分辨率",
  quality: "质量",
  voice: "音色 ID",
};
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
    const label = english ? k : names[k];
    return values.length ? (
      <Select
        chip
        key={k}
        label={label}
        value={params[k] ?? values[0]}
        choices={values}
        names={values.map((v) => (v === "auto" ? `${label} · ${english ? "auto" : "自动"}` : v))}
        onChange={(value) => change({ ...params, [k]: value })}
      />
    ) : (
      <input
        key={k}
        aria-label={label}
        placeholder={label}
        className="sky:h-7 sky:min-w-0 sky:flex-1 sky:rounded-md sky:border-0 sky:bg-muted sky:px-2 sky:text-xs sky:text-foreground sky:outline-none"
        value={params[k] ?? ""}
        onChange={(e) => change({ ...params, [k]: e.target.value })}
      />
    );
  });
}
