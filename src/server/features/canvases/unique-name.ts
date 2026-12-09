/** Source: Cindy sky-canvas canvasName.ts (MIT). */
export function uniqueCanvasName(input: string, taken: Iterable<string>): string {
  const name = input.trim().slice(0, 60);
  const keys = new Set([...taken].map((value) => value.trim().toLocaleLowerCase()));
  if (!keys.has(name.toLocaleLowerCase())) return name;
  const base = name.replace(/\s+\d+$/u, "") || name;
  for (let suffix = 2; ; suffix++) {
    const ending = ` ${suffix}`;
    const candidate = base.slice(0, 60 - ending.length).trimEnd() + ending;
    if (!keys.has(candidate.toLocaleLowerCase())) return candidate;
  }
}
