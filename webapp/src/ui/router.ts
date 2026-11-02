import { useEffect, useState } from "preact/hooks";

export type Route =
  | { name: "home" }
  | { name: "training" }
  | { name: "workout"; sessionId: string }
  | { name: "rest"; day: string }
  | { name: "history" }
  | { name: "methods" }
  | { name: "diet" }
  | { name: "progress" }
  | { name: "settings" };

const SIMPLE = ["training", "history", "methods", "diet", "progress", "settings"] as const;

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, "");
  const [first, second] = path.split("/");
  if (first === "workout" && second) return { name: "workout", sessionId: decodeURIComponent(second) };
  if (first === "rest" && second && /^\d{4}-\d{2}-\d{2}$/.test(second)) return { name: "rest", day: second };
  const simple = SIMPLE.find((name) => name === first);
  return simple ? { name: simple } : { name: "home" };
}

export function routeHash(route: Route): string {
  if (route.name === "rest") return `#/rest/${route.day}`;
  return route.name === "workout" ? `#/workout/${encodeURIComponent(route.sessionId)}` : route.name === "home" ? "#/" : `#/${route.name}`;
}

export function parentOf(route: Route): Route {
  switch (route.name) {
    case "workout":
    case "rest":
    case "history":
    case "methods":
      return { name: "training" };
    default:
      return { name: "home" };
  }
}

/** Pantallas desde las que se ha ido avanzando, para volver exactamente a la anterior. */
const backStack: string[] = [];

/**
 * Cambia de pantalla sin añadir entradas al historial del navegador: la vuelta atrás la lleva `backStack`. Con
 * entradas, el gesto de volver de iOS enseñaba una foto de la pantalla anterior tomada al salir de ella (p. ej.
 * con el temporizador de descanso ya parado aún en marcha) hasta que se redibujaba.
 */
export function navigate(route: Route, options: { replace?: boolean } = {}): void {
  if (!options.replace) backStack.push(location.hash || "#/");
  history.replaceState(null, "", routeHash(route));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/**
 * Vuelve a la pantalla anterior (o a la padre si se entró directamente). Se sustituye la entrada del historial en lugar de usar
 * `history.back()`, que en iOS es asíncrono y retrasa la respuesta al gesto.
 */
export function goBack(current: Route): void {
  let previous = backStack.pop();
  // Tras un reemplazo (p. ej. ACABADO vuelve a ENTRENE) la pila puede apuntar a la pantalla actual.
  while (previous !== undefined && previous === (location.hash || "#/")) previous = backStack.pop();
  if (previous !== undefined) {
    history.replaceState(null, "", previous);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    navigate(parentOf(current), { replace: true });
  }
}

/**
 * Hojas encima de la pantalla (la «i» de un ejercicio) con una entrada propia en el historial, para que el gesto de
 * volver de iOS solo las cierre. Una entrada de hoja sin hoja abierta (la deja el gesto de avanzar desde el borde
 * derecho, que vuelve a una hoja ya cerrada) se salta: si no, hacía falta volver dos veces para salir de la sesión.
 */
let sheetClose: (() => void) | null = null;

function isSheetEntry(): boolean {
  const state = history.state as { sheet?: boolean; exerciseInfo?: boolean } | null;
  return state?.sheet === true || state?.exerciseInfo === true;
}

/** Abre una hoja con su entrada en el historial. Devuelve la limpieza para cuando la hoja desaparece. */
export function openSheetEntry(onClose: () => void): () => void {
  if (!isSheetEntry()) history.pushState({ sheet: true }, "");
  sheetClose = onClose;
  return () => {
    if (sheetClose === onClose) sheetClose = null;
  };
}

/** Cierra la hoja quitando su entrada del historial, igual que el gesto de volver. */
export function closeSheetEntry(onClose: () => void): void {
  if (sheetClose === onClose && isSheetEntry()) {
    history.back();
    return;
  }
  if (sheetClose === onClose) sheetClose = null;
  onClose();
}

if (typeof window !== "undefined") {
  // Los enlaces internos («#/…», p. ej. las tarjetas del inicio) también cambian de pantalla sin entrada nueva.
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link) return;
    event.preventDefault();
    navigate(parseRoute(link.getAttribute("href") ?? "#/"));
  });
  window.addEventListener("popstate", () => {
    const close = sheetClose;
    sheetClose = null;
    close?.();
    if (isSheetEntry()) history.back();
  });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(location.hash));
  useEffect(() => {
    const update = () => {
      setRoute(parseRoute(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}
