import { en, field, row } from "./common.ts";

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
        <label key={k} htmlFor={"sky-gen-" + k}>
          {english ? k : names[k]}{" "}
          {values.length ? (
            <select
              id={"sky-gen-" + k}
              className={field}
              value={params[k] ?? values[0]}
              onChange={(e) => change({ ...params, [k]: e.target.value })}
            >
              {values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ) : (
            <input
              id={"sky-gen-" + k}
              className={field}
              value={params[k] ?? ""}
              onChange={(e) => change({ ...params, [k]: e.target.value })}
            />
          )}
        </label>
      ))}
    </div>
  );
}
