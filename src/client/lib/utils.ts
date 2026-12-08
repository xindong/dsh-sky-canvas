import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({ prefix: "sky" });
export function cn(...values: ClassValue[]) {
  return merge(clsx(values));
}
