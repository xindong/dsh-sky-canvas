import type { zh as zhTable } from "../zh/index.ts";
import { canvas } from "./canvas.ts";

export const en: Record<keyof typeof zhTable, string> = { ...canvas };
