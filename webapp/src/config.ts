/** Servicio de copia en la nube (Cloudflare Worker en la cuenta del usuario). Vacío = función desactivada. */
export const SYNC_API_URL = "https://health-tracker-sync.health-tracker-sync.workers.dev";

/**
 * Copia en la nube fija de esta app: todos los iPhone la usan y, al abrir la app, suben lo suyo y recuperan lo
 * de los demás sin hacer nada. Decisión del usuario: como la web es pública, quien lea este código podría leer o
 * cambiar los datos de la copia.
 */
export const SYNC_GROUP_KEY = "BjvInaU6FxbOl6wgOeBQWFFY-7moWp2-R3WMhyJ0Ub4";
