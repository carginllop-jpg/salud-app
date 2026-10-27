import type { AuthContext } from "./auth";
import type { Env } from "./env";

export interface RequestContext {
  request: Request;
  env: Env;
  url: URL;
  now: number;
  clientKey: string;
}

export interface AuthenticatedContext extends RequestContext {
  auth: AuthContext;
}
