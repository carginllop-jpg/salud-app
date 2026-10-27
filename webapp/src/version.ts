declare const __BUILD_TIME__: string;

/** Fecha y hora del build, visible en Ajustes para saber qué versión está instalada. */
export const APP_VERSION: string =
  typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__.slice(0, 16).replace("T", " ") + " UTC" : "desarrollo";
