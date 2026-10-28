import type { AccentColor, Theme } from "./domain/types";

/**
 * Colores de los detalles. Cada uno tiene un tono para modo claro y otro para oscuro, y el color del texto
 * que va encima (`on`), para que se lea en los dos modos.
 */
export const ACCENT_COLORS: Record<AccentColor, { label: string; light: string; dark: string; onLight: string; onDark: string }> = {
  rojo: { label: "Rojo", light: "#e31c21", dark: "#e31c21", onLight: "#ffffff", onDark: "#ffffff" },
  naranja: { label: "Naranja", light: "#d9480f", dark: "#ff8c1a", onLight: "#ffffff", onDark: "#000000" },
  amarillo: { label: "Amarillo", light: "#a87b00", dark: "#ffd60a", onLight: "#ffffff", onDark: "#000000" },
  lima: { label: "Lima", light: "#5c940d", dark: "#a9e34b", onLight: "#ffffff", onDark: "#000000" },
  verde: { label: "Verde", light: "#1a7f37", dark: "#3fb950", onLight: "#ffffff", onDark: "#000000" },
  turquesa: { label: "Turquesa", light: "#0c8599", dark: "#3bc9db", onLight: "#ffffff", onDark: "#000000" },
  azul: { label: "Azul", light: "#1c64f2", dark: "#4dabf7", onLight: "#ffffff", onDark: "#000000" },
  morado: { label: "Morado", light: "#7048e8", dark: "#b197fc", onLight: "#ffffff", onDark: "#000000" },
  rosa: { label: "Rosa", light: "#d6336c", dark: "#f783ac", onLight: "#ffffff", onDark: "#000000" },
  bronce: { label: "Bronce", light: "#a0612b", dark: "#e0a36b", onLight: "#ffffff", onDark: "#000000" },
  indigo: { label: "Índigo", light: "#4338ca", dark: "#a5b4fc", onLight: "#ffffff", onDark: "#000000" },
  // Negro en modo claro y blanco en modo oscuro.
  monocromo: { label: "Monocromo", light: "#000000", dark: "#ffffff", onLight: "#ffffff", onDark: "#000000" },
};

export function isAccentColor(value: unknown): value is AccentColor {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ACCENT_COLORS, value);
}

/** Aplica el color elegido; las hojas de estilo eligen el tono claro u oscuro según el modo. */
export function applyAccent(accent: AccentColor): void {
  const color = ACCENT_COLORS[accent] ?? ACCENT_COLORS.rojo;
  const style = document.documentElement.style;
  style.setProperty("--accent-light", color.light);
  style.setProperty("--accent-dark", color.dark);
  style.setProperty("--on-accent-light", color.onLight);
  style.setProperty("--on-accent-dark", color.onDark);
}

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
