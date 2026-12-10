import type { Context } from "@deepseek-ai/cordis";
import { installLocale } from "../i18n/index.ts";

/** Stand-in for the host locale service, so the real installLocale path runs; pick with ?lang=en. */
export function installDevLocale() {
  const lang = new URLSearchParams(location.search).get("lang") ?? "zh";
  const dictionaries = new Map<string, Record<string, Record<string, string>>>();
  const service = {
    register: (ns: string, value: Record<string, Record<string, string>>) => {
      dictionaries.set(ns, value);
      return () => dictionaries.delete(ns);
    },
    bind: (ns: string) => (key: string, params?: Record<string, unknown>) => {
      const dictionary = dictionaries.get(ns);
      const text = dictionary?.[lang]?.[key] ?? dictionary?.en?.[key] ?? key;
      return text.replace(/\{(\w+)\}/g, (match, name) => String(params?.[name] ?? match));
    },
  };
  installLocale({ locale: service, effect: (run: () => unknown) => run() } as unknown as Context);
}
