import { render } from "preact";
import { App } from "./app";
import { SaludStore } from "./data/store";
import { requestPersistentStorage } from "./platform";
import { applyTheme } from "./theme";
import { registerServiceWorker } from "./updates";
import "./styles.css";

async function start(): Promise<void> {
  const root = document.getElementById("app");
  if (!root) return;
  try {
    const store = await SaludStore.open();
    applyTheme(store.settings.theme);
    render(<App store={store} />, root);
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
