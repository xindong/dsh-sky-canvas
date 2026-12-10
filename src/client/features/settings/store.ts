import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { create } from "zustand";
import {
  type GeneralSettings,
  resolveGeneral,
  type SendSettings,
} from "../../../shared/settings.ts";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";

const LOCAL = "sky-canvas:general";
function local(): GeneralSettings {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? "{}") ?? {};
  } catch {
    return {};
  }
}
interface SettingsState {
  general: GeneralSettings;
  send: SendSettings;
  open: boolean;
  setGeneral(general: GeneralSettings): void;
  setSend(send: SendSettings): void;
  setOpen(open: boolean): void;
}
/** 上次的设置记在本地，页面一打开就按它画网格，不等后台读完 */
export const useSettings = create<SettingsState>((set) => ({
  general: local(),
  send: {},
  open: false,
  setSend: (send) => set({ send }),
  setGeneral: (general) => {
    try {
      localStorage.setItem(LOCAL, JSON.stringify(general));
    } catch {
      /* 本地存不了不影响后台记录 */
    }
    set({ general });
  },
  setOpen: (open) => set({ open }),
}));
export const general = () => resolveGeneral(useSettings.getState().general);
const system = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
export const reducedMotion = () => {
  const motion = general().motion;
  return motion === "system" ? Boolean(system?.matches) : motion === "reduce";
};
/** 把后台设置同步到本地状态。 */
export function useSettingsSync() {
  const query = useQuery({
    queryKey: ["sky-canvas", "settings"],
    queryFn: async () => {
      const res = await api["sky-canvas"].api.settings.$get();
      if (!res.ok) throw new Error(translate("settings.loadFailed", { status: res.status }));
      return res.json();
    },
  });
  useEffect(() => {
    if (!query.data) return;
    useSettings.getState().setGeneral(query.data.general);
    useSettings.getState().setSend(query.data.send);
  }, [query.data]);
}
export async function saveGeneral(patch: GeneralSettings) {
  const previous = useSettings.getState().general;
  useSettings.getState().setGeneral({ ...previous, ...patch });
  try {
    const res = await api["sky-canvas"].api.settings.$put({ json: { general: patch } });
    if (!res.ok) throw new Error(translate("settings.saveFailed", { status: res.status }));
    useSettings.getState().setGeneral((await res.json()).general);
  } catch (cause) {
    useSettings.getState().setGeneral(previous);
    throw cause;
  }
}
/** preferences === null restores the default text. */
export async function saveSend(preferences: string | null) {
  const res = await api["sky-canvas"].api.settings.$put({ json: { send: { preferences } } });
  if (!res.ok) throw new Error(translate("settings.saveFailed", { status: res.status }));
  useSettings.getState().setSend((await res.json()).send);
}

/** 页面 CSS 动画看根元素的 data-reduce-motion，与 board.motion 同一规则 */
export function installReducedMotion() {
  const apply = () =>
    document.documentElement.toggleAttribute("data-reduce-motion", reducedMotion());
  apply();
  system?.addEventListener("change", apply);
  const off = useSettings.subscribe((state, previous) => {
    if (state.general !== previous.general) apply();
  });
  return () => {
    system?.removeEventListener("change", apply);
    off();
  };
}
