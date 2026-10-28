export interface Env {
  DB: D1Database;
  APP_VERSION?: string;
  /** Orígenes web autorizados (separados por comas) para CORS. */
  ALLOWED_ORIGINS?: string;
}
