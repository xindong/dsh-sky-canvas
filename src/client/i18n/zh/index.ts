import { assets } from "./assets.ts";
import { canvas } from "./canvas.ts";
import { playbooks } from "./playbooks.ts";
import { settings } from "./settings.ts";

export const zh = { ...canvas, ...settings, ...assets, ...playbooks };
