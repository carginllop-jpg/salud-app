import { authenticate } from "./auth";
import type { AuthenticatedContext, RequestContext } from "./context";
import { preflight, withCors } from "./cors";
import { sha256Hex } from "./crypto";
import type { Env } from "./env";
import { ApiError, errorResponse, json, toIso } from "./http";
import { enforceRateLimit, RATE_LIMITS } from "./rateLimit";
import { listDevices, revokeDevice } from "./routes/devices";
import { createGroup } from "./routes/groups";
import { createPairingCode, redeemPairingCode } from "./routes/pairing";
import { pull, push } from "./routes/sync";

type PublicHandler = (ctx: RequestContext, params: string[]) => Promise<Response>;
type PrivateHandler = (ctx: AuthenticatedContext, params: string[]) => Promise<Response>;

type Route =
  | { name: string; method: string; pattern: RegExp; authenticated: false; handler: PublicHandler }
  | { name: string; method: string; pattern: RegExp; authenticated: true; handler: PrivateHandler };

const ROUTES: Route[] = [
  { name: "health", method: "GET", pattern: /^\/health$/, authenticated: false, handler: health },
  { name: "groups.create", method: "POST", pattern: /^\/v1\/groups$/, authenticated: false, handler: createGroup },
  {
    name: "pairing.create",
    method: "POST",
    pattern: /^\/v1\/pairing-codes$/,
    authenticated: true,
    handler: createPairingCode,
  },
  {
    name: "pairing.redeem",
    method: "POST",
    pattern: /^\/v1\/pairing-codes\/redeem$/,
    authenticated: false,
    handler: redeemPairingCode,
  },
  { name: "devices.list", method: "GET", pattern: /^\/v1\/devices$/, authenticated: true, handler: listDevices },
  {
    name: "devices.revoke",
    method: "DELETE",
    pattern: /^\/v1\/devices\/([^/]+)$/,
    authenticated: true,
    handler: (ctx, params) => revokeDevice(ctx, params[0] ?? ""),
  },
  { name: "sync.push", method: "POST", pattern: /^\/v1\/sync\/push$/, authenticated: true, handler: push },
  { name: "sync.pull", method: "GET", pattern: /^\/v1\/sync\/pull$/, authenticated: true, handler: pull },
];

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const started = Date.now();
  const url = new URL(request.url);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return preflight(request, env);
  let routeName = "unmatched";
  let response: Response;

  try {
    const candidates = ROUTES.filter((route) => route.pattern.test(path));
    const route = candidates.find((candidate) => candidate.method === method);
    if (!route) {
      if (candidates.length > 0) {
        throw new ApiError(405, "method_not_allowed", "Método no permitido.", {
          allow: candidates.map((candidate) => candidate.method).join(", "),
        });
      }
      throw new ApiError(404, "not_found", "Ruta no encontrada.");
    }
    routeName = route.name;
    const params = (route.pattern.exec(path) ?? []).slice(1);
    const ctx: RequestContext = {
      request,
      env,
      url,
      now: started,
      clientKey: await clientKey(request),
    };

    if (route.name !== "health") {
      await enforceRateLimit(env.DB, `ip:${ctx.clientKey}`, RATE_LIMITS.ipGlobal, ctx.now);
    }
    if (route.authenticated) {
      const auth = await authenticate(request, env, ctx.now);
      await enforceRateLimit(env.DB, `device:${auth.deviceId}`, RATE_LIMITS.device, ctx.now);
      response = await route.handler({ ...ctx, auth }, params);
    } else {
      response = await route.handler(ctx, params);
    }
  } catch (error) {
    if (error instanceof ApiError) {
      response = errorResponse(error);
    } else {
      const name = error instanceof Error ? error.name : "UnknownError";
      const message = error instanceof Error ? error.message.slice(0, 200) : "";
      console.error(JSON.stringify({ event: "unhandled_error", route: routeName, name, message }));
      response = errorResponse(new ApiError(500, "internal_error", "Error interno del servidor."));
    }
  }

  console.log(
    JSON.stringify({ event: "request", route: routeName, method, status: response.status, ms: Date.now() - started }),
  );
  return withCors(response, request, env);
}

async function health(ctx: RequestContext): Promise<Response> {
  try {
    await ctx.env.DB.prepare("SELECT 1").first();
  } catch {
    throw new ApiError(503, "service_unavailable", "Base de datos no disponible.");
  }
  return json({ status: "ok", version: ctx.env.APP_VERSION ?? "unknown", time: toIso(ctx.now) });
}

/** Clave anónima del cliente para rate limiting: nunca se guarda la IP en claro. */
async function clientKey(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  return (await sha256Hex(`client:${ip}`)).slice(0, 32);
}
