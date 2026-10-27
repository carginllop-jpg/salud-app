import { useEffect, useState } from "preact/hooks";

// Actualizaciones: cada despliegue publica un service worker nuevo. Se instala en segundo plano
// y la app ofrece recargar. Los datos están en IndexedDB y no se ven afectados.

let waitingWorker: ServiceWorker | null = null;
const listeners = new Set<(available: boolean) => void>();

function setWaiting(worker: ServiceWorker | null): void {
  waitingWorker = worker;
  for (const listener of listeners) listener(worker !== null);
}

export function useUpdateAvailable(): boolean {
  const [available, setAvailable] = useState(waitingWorker !== null);
  useEffect(() => {
    listeners.add(setAvailable);
    return () => {
      listeners.delete(setAvailable);
    };
  }, []);
  return available;
}

export function applyUpdate(): void {
  if (waitingWorker) waitingWorker.postMessage("skip-waiting");
  else location.reload();
}

export async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.register("./sw.js");
  const hadController = navigator.serviceWorker.controller !== null;

  const track = (worker: ServiceWorker | null) => {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker);
    });
  };
  if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
  track(registration.installing);
  registration.addEventListener("updatefound", () => track(registration.installing));

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // La primera instalación también cambia de controlador; solo se recarga si ya había una versión.
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  // Al volver a la app se comprueba si hay versión nueva.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void registration.update().catch(() => undefined);
  });
}
