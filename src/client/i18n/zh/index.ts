import { assets } from "./assets.ts";
import { canvas } from "./canvas.ts";
import { composer } from "./composer.ts";
import { misc } from "./misc.ts";
import { playbooks } from "./playbooks.ts";
import { settings } from "./settings.ts";

export const zh = { ...canvas, ...composer, ...settings, ...assets, ...playbooks, ...misc };
