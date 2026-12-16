import { type Provider, supported } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import { en } from "./common.ts";
export function Models({ draft, set }: { draft: Provider; set: (p: Provider) => void }) {
  return (
    <>
      {" "}
      <strong>{en() ? "Enabled models" : "启用模型"}</strong>
      {supported(draft.protocol).map((m) => (
        <label key={m}>
          <input
            type="checkbox"
            checked={draft.models.includes(m)}
            onChange={(e) =>
              set({
                ...draft,
                models: e.target.checked
                  ? [...draft.models, m]
                  : draft.models.filter((x) => x !== m),
              })
            }
          />{" "}
          {modelLabel(m)}
        </label>
      ))}
    </>
  );
}
