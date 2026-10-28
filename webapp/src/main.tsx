import { render } from "preact";
import { App } from "./app";
import { SYNC_API_URL, SYNC_GROUP_KEY } from "./config";
import { SaludStore } from "./data/store";
import { CloudSync } from "./data/sync";
import { requestPersistentStorage } from "./platform";
import { applyAccent, applyTheme } from "./theme";
import { registerServiceWorker } from "./updates";
import "./styles.css";

async function start(): Promise<void> {
  const root = document.getElementById("app");
  if (!root) return;
  try {
    const store = await SaludStore.open();
    applyTheme(store.settings.theme);
    applyAccent(store.settings.accent);
    const cloud = SYNC_API_URL ? await CloudSync.open(store, { api: SYNC_API_URL, groupKey: SYNC_GROUP_KEY }).catch(() => null) : null;
    render(<App store={store} cloud={cloud} />, root);
    if (cloud) {
      // La copia en la nube se activa sola y sincroniza al abrir, al recuperar la conexión y al volver a la app.
      void cloud.connect();
      window.addEventListener("online", () => void cloud.connect());
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void cloud.connect();
        // Al salir de la app se guarda al momento lo pendiente de subir.
        else void cloud.saveNow();
      });
      window.addEventListener("pagehide", () => void cloud.saveNow());
      // Con la app abierta, también cada 5 minutos: así llega lo que se apunte en otro iPhone.
      setInterval(() => {
        if (document.visibilityState === "visible") void cloud.connect();
      }, 5 * 60_000);
    }
    void requestPersistentStorage();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    root.innerHTML = "";
    const box = document.createElement("div");
    box.className = "fatal";
    const title = document.createElement("strong");
    title.textContent = "No se pudo abrir la base de datos local";
    const detail = document.createElement("p");
    detail.textContent = `${message} Tus datos no se han borrado. Cierra la app por completo y vuelve a abrirla.`;
    box.append(title, detail);
    root.append(box);
  }
  if (import.meta.env.PROD) {
    void registerServiceWorker().catch(() => undefined);
  }
}

void start();
