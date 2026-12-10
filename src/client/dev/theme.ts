import "./host-tokens.css";

/** The host owns the theme; the dev bridge mimics it. ?theme=dark switches like the host does. */
export function installDevTheme() {
  const dark = new URLSearchParams(location.search).get("theme") === "dark";
  document.body.toggleAttribute("data-ds-dark-theme", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}
