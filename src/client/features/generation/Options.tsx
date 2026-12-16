import { en, field, row } from "./common.ts";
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
  return (
    <div className={row}>
      {Object.entries(options).map(([k, values]) => (
        <div key={k} className="sky:grid sky:gap-1.5 sky:flex-1 sky:min-w-28">
          {english ? k : names[k]}
          {values.length ? (
            <Select
              label={english ? k : names[k]}
              choices={values}
              value={params[k] ?? values[0]}
              onChange={(v) => change({ ...params, [k]: v })}
            />
          ) : (
            <input
              aria-label={english ? k : names[k]}
              className={field}
              value={params[k] ?? ""}
              onChange={(e) => change({ ...params, [k]: e.target.value })}
            />
          )}
        </div>
      ))}
    </div>
  );
}
