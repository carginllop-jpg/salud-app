import { describe, expect, it } from "vitest";
import { bodyMetricPayload, call, createGroup, mutation, pairNewDevice, readJson } from "./helpers";

describe("autenticación y dispositivos", () => {
  it("rechaza peticiones sin token, con token mal formado o desconocido", async () => {
    expect((await call("GET", "/v1/devices")).status).toBe(401);
    expect((await call("GET", "/v1/devices", { token: "corto" })).status).toBe(401);
    const unknown = await call("GET", "/v1/devices", { token: "A".repeat(43) });
    expect(unknown.status).toBe(401);
    expect(unknown.headers.get("www-authenticate")).toBe("Bearer");
    expect((await readJson<{ error: { code: string } }>(unknown)).error.code).toBe("unauthorized");
  });

  it("un dispositivo revocado pierde acceso inmediatamente", async () => {
    const owner = await createGroup();
    const second = await pairNewDevice(owner);

    const revoke = await call("DELETE", `/v1/devices/${second.deviceId}`, { token: owner.token });
    expect(revoke.status).toBe(204);

    expect((await call("GET", "/v1/devices", { token: second.token })).status).toBe(401);
    const pushAttempt = await call("POST", "/v1/sync/push", {
      token: second.token,
      body: { mutations: [mutation({ id: crypto.randomUUID(), payload: bodyMetricPayload() })] },
    });
    expect(pushAttempt.status).toBe(401);
    expect((await call("GET", "/v1/devices", { token: owner.token })).status).toBe(200);

    const listed = await readJson<{ devices: Array<{ id: string; revokedAt: string | null }> }>(
      await call("GET", "/v1/devices", { token: owner.token }),
    );
    expect(listed.devices.find((device) => device.id === second.deviceId)?.revokedAt).not.toBeNull();
  });

  it("revocar de nuevo es idempotente", async () => {
    const owner = await createGroup();
    const second = await pairNewDevice(owner);
    expect((await call("DELETE", `/v1/devices/${second.deviceId}`, { token: owner.token })).status).toBe(204);
    expect((await call("DELETE", `/v1/devices/${second.deviceId}`, { token: owner.token })).status).toBe(204);
  });

  it("no permite revocar ni ver dispositivos de otro grupo", async () => {
    const groupA = await createGroup("A");
    const groupB = await createGroup("B");

    const revoke = await call("DELETE", `/v1/devices/${groupB.deviceId}`, { token: groupA.token });
    expect(revoke.status).toBe(404);
    expect((await call("GET", "/v1/devices", { token: groupB.token })).status).toBe(200);

    const listA = await readJson<{ devices: Array<{ id: string }> }>(
      await call("GET", "/v1/devices", { token: groupA.token }),
    );
    expect(listA.devices.map((device) => device.id)).toEqual([groupA.deviceId]);

    expect((await call("DELETE", "/v1/devices/no-es-uuid", { token: groupA.token })).status).toBe(404);
  });
});
