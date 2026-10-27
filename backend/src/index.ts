import type { Env } from "./env";
import { runMaintenance } from "./maintenance";
import { handleRequest } from "./router";

export default {
  async fetch(request, env): Promise<Response> {
    return handleRequest(request, env);
  },
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(runMaintenance(env, Date.now()));
  },
} satisfies ExportedHandler<Env>;
