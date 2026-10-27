import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { RATE_LIMITS } from "../src/rateLimit";
import { call, createGroup, readJson } from "./helpers";

describe("POST /v1/groups", () => {
  it("crea grupo, dispositivo y token de 256 bits almacenado solo como hash", async () => {
    const response = await call("POST", "/v1/groups", { body: { deviceName: "iPhone 14 Pro" } });
    expect(response.status).toBe(201);
    const body = await readJson<{ groupId: string; deviceId: string; token: string }>(response);
    expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.groupId).toMatch(/^[0-9a-f-]{36}$/);

    const device = await env.DB.prepare("SELECT group_id, name, token_hash FROM devices WHERE id = ?1")
      .bind(body.deviceId)
      .first<{ group_id: string; name: string; token_hash: string }>();
    expect(device?.group_id).toBe(body.groupId);
    expect(device?.name).toBe("iPhone 14 Pro");
    expect(device?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(device?.token_hash).not.toContain(body.token);

    const cursor = await env.DB.prepare("SELECT value FROM group_cursors WHERE group_id = ?1")
      .bind(body.groupId)
      .first<{ value: number }>();
    expect(cursor?.value).toBe(0);
  });

  it("genera tokens distintos en cada grupo", async () => {
    const first = await createGroup();
    const second = await createGroup();
    expect(first.token).not.toBe(second.token);
    expect(first.groupId).not.toBe(second.groupId);
  });

  it("rechaza cuerpos inválidos", async () => {
    const missing = await call("POST", "/v1/groups", { body: {} });
    expect(missing.status).toBe(400);
    expect((await readJson<{ error: { code: string } }>(missing)).error.code).toBe("invalid_request");

    const extra = await call("POST", "/v1/groups", { body: { deviceName: "a", admin: true } });
    expect(extra.status).toBe(400);

    const tooLong = await call("POST", "/v1/groups", { body: { deviceName: "x".repeat(61) } });
    expect(tooLong.status).toBe(400);

    const notJson = await call("POST", "/v1/groups", { rawBody: "{nope" });
    expect(notJson.status).toBe(400);
    expect((await readJson<{ error: { code: string } }>(notJson)).error.code).toBe("invalid_json");

    const wrongType = await call("POST", "/v1/groups", { rawBody: "deviceName=a", contentType: "text/plain" });
    expect(wrongType.status).toBe(415);
  });

  it("limita la creación de grupos por cliente", async () => {
    const ip = "rate-limit-groups";
    for (let index = 0; index < RATE_LIMITS.createGroup.limit; index++) {
      const response = await call("POST", "/v1/groups", { ip, body: { deviceName: `d${index}` } });
      expect(response.status).toBe(201);
    }
    const limited = await call("POST", "/v1/groups", { ip, body: { deviceName: "extra" } });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await readJson<{ error: { code: string } }>(limited)).error.code).toBe("rate_limited");
  });
});

describe("rutas generales", () => {
  it("GET /health responde ok", async () => {
    const response = await call("GET", "/health");
    expect(response.status).toBe(200);
    expect(await readJson<{ status: string; version: string }>(response)).toMatchObject({
      status: "ok",
      version: "test",
    });
  });

  it("devuelve 404 y 405 con errores estables", async () => {
    const missing = await call("GET", "/v1/unknown");
    expect(missing.status).toBe(404);
    expect((await readJson<{ error: { code: string } }>(missing)).error.code).toBe("not_found");

    const wrongMethod = await call("GET", "/v1/groups");
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get("allow")).toBe("POST");
  });
});
