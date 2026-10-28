// IndexedDB guarda los datos en el propio iPhone. Las actualizaciones de la app no tocan esta base
// de datos: solo `upgrade` puede cambiar su estructura, y nunca debe borrar registros del usuario.

export const DB_NAME = "salud";
export const DB_VERSION = 2;

/** Almacenes creados en la versión 1. */
const V1_STORES = ["sessions", "exerciseLogs", "sets", "metrics", "settings"] as const;
/** Datos del usuario que se copian en la nube. */
export const DATA_STORES = ["sessions", "exerciseLogs", "sets", "metrics"] as const;
export type DataStoreName = (typeof DATA_STORES)[number];
export const STORE_NAMES = [...V1_STORES, "sync"] as const;
export type StoreName = (typeof STORE_NAMES)[number];

export type Write =
  | { store: StoreName; put: { id: string } }
  | { store: StoreName; delete: string };

/**
 * Migraciones por versión. Para cambiar el esquema: sube `DB_VERSION` y añade un bloque
 * `if (oldVersion < N)` que transforme los datos existentes sin perderlos.
 */
function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    for (const name of V1_STORES) {
      db.createObjectStore(name, { keyPath: "id" });
    }
  }
  if (oldVersion < 2) {
    // Estado de la copia en la nube (clave, cursor, cambios pendientes). No toca los datos.
    db.createObjectStore("sync", { keyPath: "id" });
  }
}

export function openDatabase(factory: IDBFactory, name: string = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, DB_VERSION);
    request.onupgradeneeded = (event) => upgrade(request.result, event.oldVersion);
    request.onsuccess = () => {
      const db = request.result;
      // Si otra pestaña abre una versión más nueva, se cierra esta conexión para no bloquearla.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("No se pudo abrir la base de datos."));
    request.onblocked = () => reject(new Error("La base de datos está abierta en otra pestaña. Ciérrala y vuelve a intentarlo."));
  });
}

export function readAll<T>(db: IDBDatabase, store: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error ?? new Error(`No se pudo leer ${store}.`));
  });
}

/** Aplica todas las escrituras en una única transacción: o se guardan todas o ninguna. */
export function writeAll(db: IDBDatabase, writes: readonly Write[]): Promise<void> {
  if (writes.length === 0) return Promise.resolve();
  const stores = [...new Set(writes.map((write) => write.store))];
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, "readwrite");
    for (const write of writes) {
      const objectStore = transaction.objectStore(write.store);
      if ("put" in write) objectStore.put(write.put);
      else objectStore.delete(write.delete);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("No se pudo guardar."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Guardado cancelado."));
  });
}
