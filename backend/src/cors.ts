import type { Env } from "./env";

/** La app web publicada en GitHub Pages. */
const DEFAULT_ALLOWED_ORIGINS = ["https://carginllop-jpg.github.io"];

function allowedOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const allowed = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(",").map((item) => item.trim()).filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS;
  return allowed.includes(origin) ? origin : null;
}

/** Respuesta a la petición previa (preflight) del navegador. */
export function preflight(request: Request, env: Env): Response {
  const origin = allowedOrigin(request, env);
  if (!origin) return new Response(null, { status: 403, headers: { vary: "Origin" } });
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
      "access-control-allow-headers": "authorization, content-type",
      "access-control-max-age": "86400",
      vary: "Origin",
    },
  });
}

/** Añade las cabeceras CORS solo para orígenes autorizados; las apps nativas no envían Origin. */
export function withCors(response: Response, request: Request, env: Env): Response {
  const origin = allowedOrigin(request, env);
  const headers = new Headers(response.headers);
  headers.append("vary", "Origin");
  if (origin) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-expose-headers", "retry-after");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
