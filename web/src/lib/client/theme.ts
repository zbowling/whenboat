// Applies the rider's theme from Settings → Display: Automatic (the system's), Light or Dark. Kept in
// localStorage (`wb:theme`) and applied as `data-theme` on the root, which
// tokens.css reads; public/theme.js applies it before the first paint.
// Rules: docs/design/components.md, "Settings".

export type Theme = "auto" | "light" | "dark";

const KEY = "wb:theme";
/** Fired on the document when the theme changes, so drawn things (the Live boats map) can follow. */
export const THEME_EVENT = "wb:theme";

export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

/** Whether the page shows its dark theme now: the rider's choice, or the system's. */
export function isDark(): boolean {
  const t = document.documentElement.dataset.theme;
  if (t === "dark") return true;
  if (t === "light") return false;
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(t: Theme): void {
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try {
    if (t === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {
    // Storage blocked: the choice lasts for this page.
  }
  document.dispatchEvent(new Event(THEME_EVENT));
}

/** Wires the Theme radios (`name="s-theme"`) in Settings. */
export function bootTheme(): void {
  const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="s-theme"]')];
  const current = savedTheme();
  for (const r of radios) {
    r.checked = r.value === current;
    r.addEventListener("change", () => {
      if (r.checked) applyTheme(r.value as Theme);
    });
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (savedTheme() === "auto") document.dispatchEvent(new Event(THEME_EVENT));
  });
}
