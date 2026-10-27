declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    APP_VERSION: string;
    TEST_MIGRATIONS: { name: string; queries: string[] }[];
  }
}
