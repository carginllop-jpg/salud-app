import { useEffect, useState } from "preact/hooks";

export type Route =
  | { name: "home" }
  | { name: "training" }
  | { name: "workout"; sessionId: string }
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
  const simple = SIMPLE.find((name) => name === first);
  return simple ? { name: simple } : { name: "home" };
}

export function routeHash(route: Route): string {
  return route.name === "workout" ? `#/workout/${encodeURIComponent(route.sessionId)}` : route.name === "home" ? "#/" : `#/${route.name}`;
}

export function parentOf(route: Route): Route {
  switch (route.name) {
    case "workout":
    case "history":
    case "methods":
      return { name: "training" };
    default:
      return { name: "home" };
  }
}

let forwardNavigations = 0;

export function navigate(route: Route, options: { replace?: boolean } = {}): void {
  const hash = routeHash(route);
  if (options.replace) {
    history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    forwardNavigations += 1;
    location.hash = hash;
  }
}

/** Vuelve atrás dentro de la app; si se entró directamente a una pantalla, sube a su pantalla padre. */
export function goBack(current: Route): void {
  if (forwardNavigations > 0) {
    forwardNavigations -= 1;
    history.back();
  } else {
    navigate(parentOf(current), { replace: true });
  }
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
