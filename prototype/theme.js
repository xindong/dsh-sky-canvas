/** Standalone-only ThemePresenter substitute. Production inherits DSH ctx.theme. */
const KEY = "dsh-sky-canvas-prototype-appearance";
const media = matchMedia("(prefers-color-scheme: dark)");
const choices = ["light", "dark", "system"];
let preference = "system";
try {
  const saved = localStorage.getItem(KEY);
  if (choices.includes(saved)) preference = saved;
} catch {
  /* Preview still works when local storage is unavailable. */
}
function apply() {
  const scheme = preference === "system" ? (media.matches ? "dark" : "light") : preference;
  // Only the standalone adapter owns the presenter attribute, never feature code.
  document.body.toggleAttribute("data-ds-dark-theme", scheme === "dark");
  document.documentElement.style.colorScheme = scheme;
  document.documentElement.dataset.prototypeScheme = scheme;
  window.dispatchEvent(new Event("prototype:theme"));
}
export const getAppearance = () => preference;
export function setAppearance(value) {
  if (!choices.includes(value)) return;
  preference = value;
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* Keep the in-memory preference. */
  }
  apply();
}
media.addEventListener("change", apply);
apply();
