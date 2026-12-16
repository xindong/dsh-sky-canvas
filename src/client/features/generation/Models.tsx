import { type Provider, supported } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import { en } from "./common.ts";
export function Models({ draft, set }: { draft: Provider; set: (p: Provider) => void }) {
  return (
    <div className="sky:grid sky:gap-1.5">
      <strong className="sky:font-medium">{en() ? "Enabled models" : "启用模型"}</strong>
      <div className="sky:rounded-lg sky:border sky:border-border sky:divide-y sky:divide-border sky:overflow-hidden">
        {supported(draft.protocol).map((m) => (
          <label
            key={m}
            className="sky:flex sky:items-center sky:gap-2.5 sky:py-2 sky:px-3 sky:cursor-pointer sky:hover:bg-muted sky:break-all"
          >
            <input
              type="checkbox"
              className="sky:shrink-0 sky:size-3.5 sky:accent-primary sky:cursor-pointer sky:m-0"
              checked={draft.models.includes(m)}
              onChange={(e) =>
                set({
                  ...draft,
                  models: e.target.checked
                    ? [...draft.models, m]
                    : draft.models.filter((x) => x !== m),
                })
              }
            />
            {modelLabel(m)}
          </label>
        ))}
      </div>
    </div>
  );
}
