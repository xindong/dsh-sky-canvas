import { expect, test } from "bun:test";
import { protocols } from "./generation.ts";
import { modelLabel } from "./image-models.ts";

test("every offered model has a Cindy display name", () => {
  for (const p of Object.values(protocols))
    for (const model of p.models) expect(modelLabel(model)).not.toBe(model);
});
