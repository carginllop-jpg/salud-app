import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import type { SaludStore } from "../data/store";
import type { CloudSync } from "../data/sync";

export const StoreContext = createContext<SaludStore | null>(null);

/** Devuelve la store y vuelve a pintar el componente cuando cambia algún dato. */
export function useStore(): SaludStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreContext sin proveedor");
  const [, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion((version) => version + 1)), [store]);
  return store;
}

export const CloudContext = createContext<CloudSync | null>(null);

/** Copia en la nube; vuelve a pintar el componente cuando cambia su estado. */
export function useCloud(): CloudSync | null {
  const cloud = useContext(CloudContext);
  const [, setVersion] = useState(0);
  useEffect(() => cloud?.subscribe(() => setVersion((version) => version + 1)), [cloud]);
  return cloud;
}
