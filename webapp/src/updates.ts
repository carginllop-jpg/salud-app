// Actualizaciones: cada despliegue publica un service worker nuevo, que se instala y se activa solo
// en segundo plano (skipWaiting en sw.js). La app abierta sigue con su versión, ya cargada; la
// próxima vez que se abra usa la nueva. No hay aviso ni recarga a mitad de uso: el aviso anterior
// podía aparecer sin motivo y tapar la pantalla. Los datos están en IndexedDB y no se ven afectados.

export async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.register("./sw.js");
  // Al volver a la app se comprueba si hay versión nueva.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void registration.update().catch(() => undefined);
  });
}
