import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { normalizePairingCode } from "../src/crypto";
import { RATE_LIMITS } from "../src/rateLimit";
import { call, createGroup, readJson } from "./helpers";

async function issueCode(token: string): Promise<string> {
  const response = await call("POST", "/v1/pairing-codes", { token });
  expect(response.status).toBe(201);
  const body = await readJson<{ code: string; expiresAt: string }>(response);
  expect(body.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  const ttl = Date.parse(body.expiresAt) - Date.now();
  expect(ttl).toBeGreaterThan(9 * 60_000);
  expect(ttl).toBeLessThanOrEqual(10 * 60_000);
  return body.code;
}

async function redeem(code: string, deviceName = "iPhone de Carlos", ip?: string): Promise<Response> {
  return call("POST", "/v1/pairing-codes/redeem", { body: { code, deviceName }, ip });
}

async function errorCode(response: Response): Promise<string> {
  return (await readJson<{ error: { code: string } }>(response)).error.code;
}

describe("códigos de vinculación", () => {
  it("un código válido une un dispositivo nuevo al mismo grupo con su propio token", async () => {
    const owner = await createGroup();
    const code = await issueCode(owner.token);

    const response = await redeem(code.toLowerCase().replace("-", " "));
    expect(response.status).toBe(201);
    const joined = await readJson<{ groupId: string; deviceId: string; token: string }>(response);
    expect(joined.groupId).toBe(owner.groupId);
    expect(joined.token).not.toBe(owner.token);
    expect(joined.deviceId).not.toBe(owner.deviceId);

    const devices = await call("GET", "/v1/devices", { token: joined.token });
    expect(devices.status).toBe(200);
    const list = await readJson<{ devices: Array<{ id: string; current: boolean }> }>(devices);
    expect(list.devices.map((device) => device.id).sort()).toEqual([owner.deviceId, joined.deviceId].sort());
    expect(list.devices.find((device) => device.current)?.id).toBe(joined.deviceId);
  });

  it("un código usado no concede un segundo acceso", async () => {
    const owner = await createGroup();
    const code = await issueCode(owner.token);
    expect((await redeem(code)).status).toBe(201);

    const reused = await redeem(code, "Intruso");
    expect(reused.status).toBe(400);
    expect(await errorCode(reused)).toBe("invalid_pairing_code");
  });

  it("un código caducado se rechaza", async () => {
    const owner = await createGroup();
    const code = await issueCode(owner.token);
    await env.DB.prepare("UPDATE pairing_codes SET expires_at = ?1").bind(Date.now() - 1).run();

    const response = await redeem(code);
    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("invalid_pairing_code");
  });

  it("un código incorrecto o mal formado se rechaza con el mismo error", async () => {
    const owner = await createGroup();
    await issueCode(owner.token);

    const wrong = await redeem("ZZZZ-ZZZZ");
    expect(wrong.status).toBe(400);
    expect(await errorCode(wrong)).toBe("invalid_pairing_code");

    const malformed = await redeem("123");
    expect(malformed.status).toBe(400);
    expect(await errorCode(malformed)).toBe("invalid_pairing_code");

    const notString = await call("POST", "/v1/pairing-codes/redeem", { body: { code: 12345678, deviceName: "x" } });
    expect(notString.status).toBe(400);
  });

  it("un código emitido por un dispositivo revocado deja de valer", async () => {
    const owner = await createGroup();
    const code = await issueCode(owner.token);
    const revoke = await call("DELETE", `/v1/devices/${owner.deviceId}`, { token: owner.token });
    expect(revoke.status).toBe(204);

    const response = await redeem(code);
    expect(response.status).toBe(400);
  });

  it("emitir códigos exige autenticación", async () => {
    const response = await call("POST", "/v1/pairing-codes");
    expect(response.status).toBe(401);
  });

  it("limita los intentos de canje por cliente", async () => {
    const ip = "rate-limit-redeem";
    for (let index = 0; index < RATE_LIMITS.redeemPairingCode.limit; index++) {
      expect((await redeem("ABCD-EFGH", "x", ip)).status).toBe(400);
    }
    expect((await redeem("ABCD-EFGH", "x", ip)).status).toBe(429);
  });

  it("normaliza la entrada del usuario", () => {
    expect(normalizePairingCode("abcd-efgh")).toBe("ABCDEFGH");
    expect(normalizePairingCode("o1il 2345")).toBe("01112345");
    expect(normalizePairingCode("UUUU-UUUU")).toBeNull();
    expect(normalizePairingCode("ABC")).toBeNull();
  });
});
