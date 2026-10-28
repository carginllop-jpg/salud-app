import type { Theme } from "./domain/types";

/** Aplica el tema elegido en Ajustes. "system" deja que mande el modo claro/oscuro del iPhone. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);

  const dark = theme === "dark" || (theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    // Con un tema fijo, ambas variantes de la barra de estado usan el mismo color.
    meta.content = theme === "system" ? (meta.media.includes("dark") ? "#000000" : "#ffffff") : dark ? "#000000" : "#ffffff";
  }
}
