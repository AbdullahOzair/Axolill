/**
 * Runs before first paint to put the stored (or system) theme class on <html>,
 * so there's no light/dark flash. Rendered from the root layout's <head> — a server
 * component — because React 19 warns about <script> rendered inside client components.
 * ThemeProvider keeps the class in sync after hydration.
 */
export const THEME_SCRIPT = `(() => {
  const root = document.documentElement;
  let theme = "system";
  try { theme = localStorage.getItem("theme") || theme; } catch {}
  const resolved = theme === "system"
    ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : theme;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
})();`;
