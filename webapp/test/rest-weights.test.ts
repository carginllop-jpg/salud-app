import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { PROFILES, REST_WORKOUT, REST_WORKOUT_KEY, workoutByKey } from "../src/domain/catalog";
import { SaludStore } from "../src/data/store";
import { parseSession, parseSet } from "../src/data/backup";

const profile = PROFILES[0]!.id;
const clock = () => new Date("2026-10-28T10:00:00Z");
const open = (factory = new IDBFactory()) => SaludStore.open({ factory, name: "rest-weights", clock });

describe("series de abdomen en días de descanso", () => {
  it("tres series por ejercicio; los pesos, incluido cero, sobreviven a reabrir sin mezclarse con otro día o perfil", async () => {
    const factory = new IDBFactory();
    const store = await open(factory);
    const session = store.openRestSession(profile, "2026-10-28");
    expect(REST_WORKOUT.exercises).toHaveLength(3);
    for (const [i, exercise] of REST_WORKOUT.exercises.entries()) {
      expect(exercise.targets).toHaveLength(3);
      for (const target of exercise.targets) {
        await store.saveSet(session.id, exercise.key, target.setNumber, {
          weightKg: i === 0 ? 0 : i * 2.5, reps: target.repsMax, rir: null, completed: true,
        });
      }
    }
    const sets = store.setsForSession(session.id);
    expect(sets).toHaveLength(9);
    expect(sets.every(s => s.completed)).toBe(true);
    expect(parseSession(session)).toEqual(session);
    for (const set of sets) expect(parseSet(set)).toEqual(set);
    await store.flush();
    store.close();
    const reopened = await open(factory);
    expect(reopened.openRestSession(profile, "2026-10-28").id).toBe(session.id);
    expect(reopened.setsForSession(session.id)).toHaveLength(sets.length);
    expect(reopened.setsForSession(session.id)).toEqual(expect.arrayContaining([...sets]));
    const next = reopened.openRestSession(profile, "2026-10-31");
    expect(next.id).not.toBe(session.id);
    expect(reopened.setsForSession(next.id)).toEqual([]);
    if (PROFILES[1]) {
      const other = reopened.openRestSession(PROFILES[1].id, "2026-10-28");
      expect(other.id).not.toBe(session.id);
      expect(reopened.setsForSession(other.id)).toEqual([]);
    }
    reopened.close();
  });

  it("anotar y terminar abdomen no cambia el entrenamiento de fuerza pendiente ni su ciclo", async () => {
    const store = await open();
    const strength = store.openSession(profile, "d2");
    await store.saveSet(strength.id, workoutByKey("d2")!.exercises[0]!.key, 1, { weightKg: 40, reps: 10, rir: null, completed: true });
    await store.finishSession(strength.id);
    const draft = store.openSession(profile, "d3");
    await store.saveSet(draft.id, workoutByKey("d3")!.exercises[0]!.key, 1, { weightKg: 40, reps: 10, rir: null, completed: true });
    const before = store.schedule(profile);
    const next = store.suggestedWorkoutKey(profile);
    const rest = store.openRestSession(profile, "2026-10-28");
    const exercise = REST_WORKOUT.exercises[2]!;
    await store.saveSet(rest.id, exercise.key, 1, { weightKg: 5, reps: 15, rir: null, completed: true });
    expect(store.currentWorkoutKey(profile)).toBe("d3");
    await store.finishSession(rest.id);
    expect(store.schedule(profile)).toEqual(before);
    expect(store.suggestedWorkoutKey(profile)).toBe(next);
    expect(store.lastCompletedSession(profile)?.id).toBe(strength.id);
    expect(store.lastCompletedSession(profile, REST_WORKOUT_KEY)?.id).toBe(rest.id);
    expect(store.progressRecords(profile, null).some(r => r.muscleGroup === "abdomen" && r.weightKg === 5)).toBe(true);
    const another = store.openRestSession(profile, "2026-10-31");
    expect(store.previousSets(profile, exercise.key, false, another.id)[0]?.weightKg).toBe(5);
    expect(store.openRestSession(profile, "2026-10-28").status).toBe("completed");
    store.close();
  });

  it("rechaza pesos inválidos sin sobrescribir lo guardado", async () => {
    const store = await open();
    const session = store.openRestSession(profile, "2026-10-28");
    const exercise = REST_WORKOUT.exercises[2]!;
    const entry = { weightKg: 5, reps: 15, rir: null, completed: true };
    await store.saveSet(session.id, exercise.key, 1, entry);
    expect(() => store.saveSet(session.id, exercise.key, 1, { ...entry, weightKg: -1 })).toThrow();
    expect(store.setsForSession(session.id)[0]?.weightKg).toBe(5);
    store.close();
  });
});
