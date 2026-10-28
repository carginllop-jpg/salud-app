import { describe, expect, it } from "vitest";
import { call, createGroup, mutation, pullChanges, pushMutations } from "./helpers";

const WEB = "https://carginllop-jpg.github.io";

function webRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    store: "metrics",
    key: "carlos:2026-10-27",
    data: { id: "carlos:2026-10-27", profileId: "carlos", day: "2026-10-27", weightKg: 85.2 },
    updatedAt: "2026-10-27T07:30:00Z",
    ...overrides,
  };
}

describe("app web", () => {
  it("responde al preflight solo desde la web autorizada", async () => {
    const allowed = await call("OPTIONS", "/v1/sync/push", { origin: WEB });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(WEB);
    expect(allowed.headers.get("access-control-allow-headers")).toContain("authorization");

    const other = await call("OPTIONS", "/v1/sync/push", { origin: "https://otra-web.example" });
    expect(other.status).toBe(403);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("añade CORS a las respuestas para la web y no para otros orígenes", async () => {
    const web = await call("POST", "/v1/groups", { body: { deviceName: "iPhone web" }, origin: WEB });
    expect(web.status).toBe(201);
    expect(web.headers.get("access-control-allow-origin")).toBe(WEB);
    const other = await call("GET", "/health", { origin: "https://otra-web.example" });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("guarda y entrega registros webRecord, también borrados", async () => {
    const owner = await createGroup();
    const id = crypto.randomUUID();
    const pushed = await pushMutations(owner.token, [mutation({ entity: "webRecord", id, payload: webRecord() })]);
    expect(pushed.results[0]).toMatchObject({ status: "applied", revision: 1 });

    const removed = await pushMutations(owner.token, [
      mutation({ entity: "webRecord", id, baseRevision: 1, deleted: true, payload: webRecord({ data: null }) }),
    ]);
    expect(removed.results[0]).toMatchObject({ status: "applied", revision: 2 });

    const pulled = await pullChanges(owner.token);
    expect(pulled.changes).toHaveLength(1);
    expect(pulled.changes[0]).toMatchObject({ entity: "webRecord", id, revision: 2, deleted: true });
  });

  it("rechaza webRecord con almacén desconocido", async () => {
    const owner = await createGroup();
    const pushed = await pushMutations(owner.token, [
      mutation({ entity: "webRecord", id: crypto.randomUUID(), payload: webRecord({ store: "settings" }) }),
    ]);
    expect(pushed.results[0]?.status).toBe("rejected");
  });
});
