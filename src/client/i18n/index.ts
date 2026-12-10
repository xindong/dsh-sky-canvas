import type { Context } from "@deepseek-ai/cordis";
import { createContext, useContext } from "react";
import { en } from "./en/index.ts";
import { zh } from "./zh/index.ts";

export const NAMESPACE = "sky-canvas";
export type MessageKey = keyof typeof zh;
export type Translate = (key: MessageKey, params?: Record<string, unknown>) => string;

declare module "@deepseek-ai/dsh-client-ui-slots/client" {
  interface LocaleNamespaceMap {
    "sky-canvas": MessageKey;
  }
}

type LocaleService = {
  register(ns: string, dictionaries: Record<string, Record<string, string>>): () => void;
  bind(ns: string): Translate;
};

let bound: Translate | undefined;

function format(template: string, params?: Record<string, unknown>) {
  return params
    ? template.replace(/\{(\w+)\}/g, (match, name) =>
        name in params ? String(params[name]) : match,
      )
    : template;
}

/** Register the dictionaries with the host locale service; Chinese stays the built-in fallback. */
export function installLocale(ctx: Context) {
  const service = (ctx as unknown as { locale?: LocaleService }).locale;
  if (!service?.register || !service.bind) return;
  ctx.effect(() => {
    const dispose = service.register(NAMESPACE, {
      zh,
      en,
      ja: en,
      es: en,
      fr: en,
      de: en,
      ru: en,
      pt: en,
    });
    bound = service.bind(NAMESPACE);
    return () => {
      bound = undefined;
      dispose?.();
    };
  }, "sky-canvas: locale");
}

/** Translate outside React; reads the host's active locale at call time. */
export const translate: Translate = (key, params) => {
  const text = bound?.(key, params);
  return text && text !== key ? text : format(zh[key], params);
};

const TranslateContext = createContext<Translate>(translate);
export const TranslateProvider = TranslateContext.Provider;
export const useT = () => useContext(TranslateContext);
