import type { zh as zhTable } from "../zh/index.ts";
import { assets } from "./assets.ts";
import { canvas } from "./canvas.ts";
import { composer } from "./composer.ts";
import { misc } from "./misc.ts";
import { playbooks } from "./playbooks.ts";
import { settings } from "./settings.ts";

export const en: Record<keyof typeof zhTable, string> = {
  ...canvas,
  ...composer,
  ...settings,
  ...assets,
  ...playbooks,
  ...misc,
};
