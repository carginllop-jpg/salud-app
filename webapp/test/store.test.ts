import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { workoutByKey } from "../src/domain/catalog";
import type { ProfileId } from "../src/domain/types";
import { BackupError } from "../src/data/backup";
import { SaludStore } from "../src/data/store";

class TestClock {
  private time = new Date("2026-10-27T08:00:00Z").getTime();
  now = () => new Date(this.time);
  advance(minutes: number) {
    this.time += minutes * 60_000;
  }
}

async function openStore(factory = new IDBFactory(), clock = new TestClock()) {
  const store = await SaludStore.open({ factory, name: "test", clock: clock.now });
  return { store, factory, clock };
}

const firstExerciseKey = (day: string) => workoutByKey(day)!.exercises[0]!.key;

/** Abre el día, registra series en el primer ejercicio y finaliza la sesión. */
async function completeSession(
  store: SaludStore,
  clock: TestClock,
  profileId: ProfileId,
  day: string,
  sets: [weight: number, reps: number][],
) {
  clock.advance(60);
  const session = store.openSession(profileId, day);
  for (const [index, [weightKg, reps]] of sets.entries()) {
    await store.saveSet(session.id, firstExerciseKey(day), index + 1, { weightKg, reps, rir: null, completed: true });
  }
  await store.finishSession(session.id);
  return session;
}

describe("persistencia", () => {
  it("el perfil seleccionado y los datos sobreviven a cerrar y reabrir", async () => {
    const { store, factory, clock } = await openStore();
    await store.selectProfile("carlos");
    const session = await completeSession(store, clock, "carlos", "d2", [[42.5, 13]]);
    await store.saveMetric("carlos", "2026-10-27", 88.4, 17);
    await store.flush();
    store.close();

    const { store: reopened } = await openStore(factory, clock);
    expect(reopened.settings.selectedProfileId).toBe("carlos");
    expect(reopened.completedSessions("carlos").map((item) => item.id)).toEqual([session.id]);
    expect(reopened.setsForSession(session.id)[0]).toMatchObject({ weightKg: 42.5, reps: 13, completed: true });
    expect(reopened.metric("carlos", "2026-10-27")).toMatchObject({ weightKg: 88.4, bodyFatPercent: 17 });
  });
});

describe("perfiles", () => {
  it("CRISTIAN y CARLOS no comparten historial", async () => {
    const { store, clock } = await openStore();
    await completeSession(store, clock, "cristian", "d1", [[100, 8]]);
    await store.saveMetric("cristian", "2026-10-27", 82, null);

    expect(store.completedSessions("carlos")).toEqual([]);
    expect(store.metrics("carlos")).toEqual([]);
    expect(store.progressRecords("carlos", null)).toEqual([]);
    expect(store.previousSets("carlos", firstExerciseKey("d1"), false, null)).toEqual([]);
    expect(store.suggestedWorkoutKey("carlos")).toBe("d1");
    expect(store.suggestedWorkoutKey("cristian")).toBe("d2");
  });
});

describe("entrenamientos", () => {
  it("la sugerencia sigue a la última sesión completada", async () => {
    const { store, clock } = await openStore();
    for (const [done, next] of [["d1", "d2"], ["d2", "d3"], ["d3", "d4"], ["d4", "d1"], ["d3", "d4"]] as const) {
      await completeSession(store, clock, "cristian", done, [[50, 10]]);
      expect(store.suggestedWorkoutKey("cristian")).toBe(next);
    }
  });

  it("los pesos anteriores son los de la sesión completada más reciente, por serie", async () => {
    const { store, clock } = await openStore();
    await completeSession(store, clock, "cristian", "d1", [[70, 9], [65, 12]]);
    await completeSession(store, clock, "cristian", "d1", [[72.5, 8], [67, 10]]);
    const next = store.openSession("cristian", "d1");
    const previous = store.previousSets("cristian", firstExerciseKey("d1"), false, next.id);
    expect(previous.map((set) => [set.setNumber, set.weightKg, set.reps])).toEqual([
      [1, 72.5, 8],
      [2, 67, 10],
    ]);
  });

  it("al corregir una sesión antigua, la referencia es la sesión anterior a ella, no una posterior", async () => {
    const { store, clock } = await openStore();
    await completeSession(store, clock, "cristian", "d1", [[60, 10]]);
    const middle = await completeSession(store, clock, "cristian", "d1", [[70, 9]]);
    await completeSession(store, clock, "cristian", "d1", [[80, 8]]);
    const previous = store.previousSets("cristian", firstExerciseKey("d1"), false, middle.id);
    expect(previous.map((set) => set.weightKg)).toEqual([60]);
  });

  it("reutiliza el borrador del día en lugar de crear otro", async () => {
    const { store } = await openStore();
    const draft = store.openSession("cristian", "d2");
    await store.saveSet(draft.id, firstExerciseKey("d2"), 1, { weightKg: 40, reps: null, rir: null, completed: false });
    expect(store.openSession("cristian", "d2").id).toBe(draft.id);
  });

  it("una serie cuenta como hecha con peso y repeticiones; ACABADO exige al menos una y ninguna a medias", async () => {
    const { store } = await openStore();
    const session = store.openSession("cristian", "d1");
    expect(() => store.finishSession(session.id)).toThrow("al menos una serie");
    await store.saveSet(session.id, firstExerciseKey("d1"), 1, { weightKg: null, reps: 10, rir: null, completed: false });
    expect(store.setsForSession(session.id)[0]?.completed).toBe(false);
    expect(() => store.finishSession(session.id)).toThrow("le falta peso o repeticiones");
    await store.saveSet(session.id, firstExerciseKey("d1"), 1, { weightKg: 60, reps: 10, rir: null, completed: false });
    expect(store.setsForSession(session.id)[0]?.completed).toBe(true);
    await store.finishSession(session.id);
    expect(store.session(session.id)?.status).toBe("completed");
  });

  it("rechaza valores fuera de rango", async () => {
    const { store } = await openStore();
    const session = store.openSession("cristian", "d1");
    const key = firstExerciseKey("d1");
    expect(() => store.saveSet(session.id, key, 1, { weightKg: 1001, reps: 5, rir: null, completed: false })).toThrow();
    expect(() => store.saveSet(session.id, key, 1, { weightKg: 50, reps: 101, rir: null, completed: false })).toThrow();
  });

  it("corregir una sesión histórica mantiene la fecha de fin y borrarla quita sus series", async () => {
    const { store, clock } = await openStore();
    const session = await completeSession(store, clock, "cristian", "d1", [[80, 9]]);
    const finishedAt = store.session(session.id)?.finishedAt;
    clock.advance(600);
    await store.saveSet(session.id, firstExerciseKey("d1"), 1, { weightKg: 85, reps: 9, rir: null, completed: true });
    await store.finishSession(session.id);
    expect(store.session(session.id)?.finishedAt).toBe(finishedAt);
    expect(store.setsForSession(session.id)[0]?.weightKg).toBe(85);

    await store.deleteSession(session.id);
    expect(store.completedSessions("cristian")).toEqual([]);
    expect(store.counts().sets).toBe(0);
    expect(store.suggestedWorkoutKey("cristian")).toBe("d1");
  });

  it("la alternativa por dolor no se mezcla con el ejercicio original", async () => {
    const { store } = await openStore();
    const press = workoutByKey("d1")!.exercises.find((exercise) => exercise.painAlternative)!;
    const session = store.openSession("cristian", "d1");
    await store.setUsedAlternative(session.id, press.key, true);
    await store.saveSet(session.id, press.key, 1, { weightKg: 40, reps: 10, rir: null, completed: true });
    await store.finishSession(session.id);
    expect(store.previousSets("cristian", press.key, false, null)).toEqual([]);
    expect(store.previousSets("cristian", press.key, true, null)).toHaveLength(1);
    expect(store.progressRecords("cristian", null).every((record) => record.usedAlternative)).toBe(true);
  });
});

describe("métricas corporales", () => {
  it("una medición por semana: la última sustituye a la anterior", async () => {
    const { store } = await openStore();
    await store.saveMetric("carlos", "2026-10-27", 85.4, null);
    await store.saveMetric("carlos", "2026-10-28", 85, 18);
    expect(store.metrics("carlos").map((metric) => [metric.day, metric.weightKg, metric.bodyFatPercent])).toEqual([["2026-10-28", 85, 18]]);
    expect(store.metric("carlos", "2026-10-27")).toBeUndefined();
    expect(store.metricForWeek("carlos", "2026-11-01")?.weightKg).toBe(85);

    await store.saveMetric("carlos", "2026-11-03", 86, null);
    expect(store.metrics("carlos")).toHaveLength(2);
    await store.deleteMetric("carlos", "2026-11-03");
    expect(store.metrics("carlos")).toHaveLength(1);
  });

  it("peso entre 70 y 90 kg con saltos de 4 kg por semana como máximo", async () => {
    const { store } = await openStore();
    expect(() => store.saveMetric("carlos", "2026-10-27", 69.9, null)).toThrow("entre 70 y 90");
    expect(() => store.saveMetric("carlos", "2026-10-27", 90.1, null)).toThrow("entre 70 y 90");
    expect(() => store.saveMetric("carlos", "2026-10-27", 80, 76)).toThrow();
    await store.saveMetric("carlos", "2026-10-27", 80, null);
    expect(() => store.saveMetric("carlos", "2026-11-03", 84.1, null)).toThrow("4 kg");
    await store.saveMetric("carlos", "2026-11-03", 84, null);
    // Tres semanas después se permiten hasta 12 kg.
    await store.saveMetric("carlos", "2026-11-24", 72, null);
    // Corregir una semana antigua también respeta la siguiente.
    expect(() => store.saveMetric("carlos", "2026-10-27", 79.9, null)).toThrow("4 kg");
  });

  it("avisa cuando pasan 7 días desde la última medición", async () => {
    const { store, clock } = await openStore();
    expect(store.metricReminderDue("carlos")).toBe(true);
    await store.saveMetric("carlos", "2026-10-27", 85, null);
    expect(store.metricReminderDue("carlos")).toBe(false);
    clock.advance(6 * 24 * 60);
    expect(store.metricReminderDue("carlos")).toBe(false);
    clock.advance(24 * 60);
    expect(store.metricReminderDue("carlos")).toBe(true);
    expect(store.metricReminderDue("cristian")).toBe(true);
  });

  it("el tema empieza en automático y se conserva al reabrir", async () => {
    const { store, factory, clock } = await openStore();
    expect(store.settings.theme).toBe("system");
    await store.updateTheme("dark");
    await store.flush();
    store.close();
    const { store: reopened } = await openStore(factory, clock);
    expect(reopened.settings.theme).toBe("dark");
  });

  it("la equivalencia de foca es configurable y validada", async () => {
    const { store } = await openStore();
    expect(store.settings.sealEquivalentKg).toBe(100);
    await store.updateSealEquivalent(250);
    expect(store.settings.sealEquivalentKg).toBe(250);
    expect(() => store.updateSealEquivalent(0)).toThrow();
  });
});

describe("copias de seguridad", () => {
  it("exportar e importar en un dispositivo vacío recupera todo", async () => {
    const { store, clock } = await openStore();
    await store.selectProfile("cristian");
    await completeSession(store, clock, "cristian", "d1", [[80, 9], [75, 11]]);
    await store.saveMetric("cristian", "2026-10-27", 82.4, 14.5);
    await store.updateSealEquivalent(150);
    const backup = JSON.parse(JSON.stringify(store.exportBackup())) as unknown;

    const { store: restored } = await openStore();
    const result = await restored.importBackup(backup);
    expect(result).toEqual({ sessions: 1, sets: 2, metrics: 1 });
    expect(restored.completedSessions("cristian")).toHaveLength(1);
    expect(restored.metric("cristian", "2026-10-27")?.weightKg).toBe(82.4);
    expect(restored.settings.sealEquivalentKg).toBe(150);
    expect(restored.previousSets("cristian", firstExerciseKey("d1"), false, null).map((set) => set.weightKg)).toEqual([80, 75]);
  });

  it("importar no borra datos ni pisa versiones más recientes", async () => {
    const { store, clock } = await openStore();
    await store.saveMetric("carlos", "2026-10-27", 85, null);
    const backup = JSON.parse(JSON.stringify(store.exportBackup())) as unknown;
    clock.advance(10);
    await store.saveMetric("carlos", "2026-10-27", 86, null);
    await store.saveMetric("carlos", "2026-11-03", 87, null);
    await store.importBackup(backup);
    expect(store.metrics("carlos").map((metric) => metric.weightKg)).toEqual([86, 87]);
  });

  it("rechaza copias mal formadas sin tocar los datos", async () => {
    const { store } = await openStore();
    await store.saveMetric("carlos", "2026-10-27", 90, null);
    await expect(store.importBackup({ format: "otra-cosa" })).rejects.toBeInstanceOf(BackupError);
    const backup = store.exportBackup() as unknown as Record<string, unknown>;
    await expect(store.importBackup({ ...backup, metrics: [{ id: "x", profileId: "intruso" }] })).rejects.toBeInstanceOf(BackupError);
    expect(store.metrics("carlos")).toHaveLength(1);
  });
});

describe("actualizaciones de la base de datos", () => {
  it("pasar de la versión 1 a la 2 conserva los datos", async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const request = factory.open("test", 1);
      request.onupgradeneeded = () => {
        for (const name of ["sessions", "exerciseLogs", "sets", "metrics", "settings"]) {
          request.result.createObjectStore(name, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("metrics", "readwrite");
        transaction.objectStore("metrics").put({
          id: "carlos:2026-10-27",
          profileId: "carlos",
          day: "2026-10-27",
          weightKg: 85,
          bodyFatPercent: null,
          measuredAt: "2026-10-27T08:00:00.000Z",
          updatedAt: "2026-10-27T08:00:00.000Z",
        });
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
      };
      request.onerror = () => reject(request.error);
    });

    const { store } = await openStore(factory);
    expect(store.metrics("carlos").map((metric) => metric.weightKg)).toEqual([85]);
    expect(await store.loadSyncState()).toBeUndefined();
  });
});

describe("rendimiento e índices", () => {
  it("los índices en caché se actualizan con cada cambio", async () => {
    const { store, clock } = await openStore();
    const first = await completeSession(store, clock, "carlos", "d1", [[80, 8]]);
    expect(store.setsForSession(first.id)).toHaveLength(1);
    expect(store.completedSessions("carlos")).toHaveLength(1);

    await store.saveSet(first.id, firstExerciseKey("d1"), 2, { weightKg: 82, reps: 7, rir: null, completed: true });
    expect(store.setsForSession(first.id).map((set) => set.setNumber)).toEqual([1, 2]);

    const second = await completeSession(store, clock, "carlos", "d2", [[40, 12]]);
    expect(store.completedSessions("carlos").map((session) => session.id)).toEqual([second.id, first.id]);

    await store.deleteSession(first.id);
    expect(store.setsForSession(first.id)).toEqual([]);
    expect(store.completedSessions("carlos").map((session) => session.id)).toEqual([second.id]);
  });

  it("un año de entrenamientos se consulta rápido", async () => {
    const { store, clock } = await openStore();
    const days = ["d1", "d2", "d3", "d4"];
    for (let week = 0; week < 52; week++) {
      for (const day of days) {
        clock.advance(60 * 24);
        const session = store.openSession("carlos", day);
        for (const exercise of workoutByKey(day)!.exercises) {
          for (let set = 1; set <= 3; set++) {
            void store.saveSet(session.id, exercise.key, set, { weightKg: 50, reps: 10, rir: null, completed: true });
          }
        }
        void store.finishSession(session.id);
      }
    }
    await store.flush();
    const started = performance.now();
    for (let render = 0; render < 20; render++) {
      store.progressRecords("carlos", null);
      store.schedule("carlos");
      for (const day of days) {
        for (const exercise of workoutByKey(day)!.exercises) store.previousSets("carlos", exercise.key, false, null);
      }
    }
    const perRender = (performance.now() - started) / 20;
    expect(store.completedSessions("carlos")).toHaveLength(208);
    // Holgado para un ordenador de pruebas lento; antes de los índices eran cientos de ms.
    expect(perRender).toBeLessThan(40);
  });
});
