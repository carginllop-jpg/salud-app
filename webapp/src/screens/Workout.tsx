import { useState } from "preact/hooks";
import { INTENSITY_LABELS, MUSCLE_GROUP_LABELS, UPPER_BODY_GROUPS, workoutByKey, type ExerciseTemplate } from "../domain/catalog";
import { formatLongDay, formatTinyDay } from "../domain/dates";
import { editableNumber, formatNumber, fromKilograms, parseDecimal, parseInteger, round, toKilograms } from "../domain/numbers";
import { repsLabel } from "../domain/planning";
import type { Profile, Session, SetEntry, SetLog, WeightUnit } from "../domain/types";
import { ValidationError } from "../domain/validation";
import type { SaludStore } from "../data/store";
import { useStore } from "../ui/context";
import { Card, Empty, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

interface RowText {
  weight: string;
  reps: string;
}

const EMPTY_ROW: RowText = { weight: "", reps: "" };

/** Notas del plan que no se muestran porque no aportan al anotar la sesión. */
const HIDDEN_NOTES = new Set(["Trabajo pesado y analítico."]);

/** Versiones cortas de las notas del plan, para que quepan en una línea. */
const SHORT_EXERCISE_NOTES: Record<string, string> = {
  "Realizamos parciales cuando lleguemos al fallo, máxima intensidad.": "Parciales al llegar al fallo, a tope",
  "Realizamos parciales en estiramiento cuando lleguemos al fallo, máxima intensidad.": "Parciales en estiramiento al fallo, a tope",
  "RIR 0 (fallo).": "Al fallo (RIR 0)",
};
const rowKey = (exerciseKey: string, setNumber: number) => `${exerciseKey}|${setNumber}`;

/**
 * Textos iniciales de cada serie: lo ya anotado en esta sesión y, si no hay nada, las repeticiones
 * de la última vez, para no tener que escribirlas si se repite lo mismo. Solo se guardan al anotar el peso.
 */
function initialTexts(store: SaludStore, session: Session, unit: WeightUnit): Record<string, RowText> {
  const texts: Record<string, RowText> = {};
  for (const exercise of workoutByKey(session.workoutKey)?.exercises ?? []) {
    const usedAlternative = store.exerciseLog(session.id, exercise.key)?.usedAlternative ?? false;
    for (const set of store.previousSets(session.profileId, exercise.key, usedAlternative, session.id)) {
      if (set.reps !== null) texts[rowKey(exercise.key, set.setNumber)] = { weight: "", reps: String(set.reps) };
    }
  }
  for (const set of store.setsForSession(session.id)) {
    texts[rowKey(set.exerciseKey, set.setNumber)] = {
      weight: set.weightKg === null ? "" : editableNumber(fromKilograms(set.weightKg, unit)),
      reps: set.reps === null ? "" : String(set.reps),
    };
  }
  return texts;
}

function describeSet(set: SetLog, unit: WeightUnit): string {
  const weight = set.weightKg === null ? "—" : formatNumber(round(fromKilograms(set.weightKg, unit), 2));
  return `${weight}×${set.reps ?? "—"}`;
}

/** Convierte los textos de una fila en valores; lanza ValidationError si alguno no es un número. */
function parseRow(text: RowText, unit: WeightUnit): SetEntry {
  const weightText = text.weight.trim();
  const repsText = text.reps.trim();
  const weight = weightText === "" ? null : parseDecimal(weightText);
  const reps = repsText === "" ? null : parseInteger(repsText);
  if ((weightText !== "" && weight === null) || (repsText !== "" && reps === null)) {
    throw new ValidationError("Número no válido.");
  }
  return {
    weightKg: weight === null ? null : toKilograms(weight, unit),
    reps,
    rir: null,
    completed: weight !== null && reps !== null,
  };
}

export function Workout(props: { profile: Profile; sessionId: string }) {
  const store = useStore();
  const session = store.session(props.sessionId);
  const unit = store.settings.weightUnit;
  const [texts, setTexts] = useState<Record<string, RowText>>(() => (session ? initialTexts(store, session, unit) : {}));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [finishError, setFinishError] = useState<string | null>(null);

  const route = { name: "workout", sessionId: props.sessionId } as const;
  const workout = session ? workoutByKey(session.workoutKey) : undefined;
  if (!session || !workout || session.profileId !== props.profile.id) {
    return (
      <Screen title="Sesión" route={route}>
        <Empty title="Sesión no encontrada" message="Puede que se haya borrado." />
      </Screen>
    );
  }

  const setsByKey = new Map(store.setsForSession(session.id).map((set) => [rowKey(set.exerciseKey, set.setNumber), set]));

  const updateField = (exerciseKey: string, setNumber: number, field: keyof RowText, value: string) => {
    const key = rowKey(exerciseKey, setNumber);
    const next = { ...(texts[key] ?? EMPTY_ROW), [field]: value };
    setTexts((all) => ({ ...all, [key]: next }));
    try {
      void store.saveSet(session.id, exerciseKey, setNumber, parseRow(next, unit));
      setErrors((current) => {
        if (!(key in current)) return current;
        const rest = { ...current };
        delete rest[key];
        return rest;
      });
    } catch (error) {
      setErrors((current) => ({ ...current, [key]: error instanceof Error ? error.message : String(error) }));
    }
  };

  const finish = () => {
    try {
      void store.finishSession(session.id);
      setFinishError(null);
      navigate({ name: "training" }, { replace: true });
    } catch (error) {
      setFinishError(error instanceof Error ? error.message : String(error));
    }
  };

  const completed = session.status === "completed";
  return (
    <Screen title={workout.title} route={route}>
      <div class="row-between">
        <span class="section-label">
          {completed ? null : <span class="dot" aria-hidden="true" />}
          {formatLongDay(new Date(session.date))}
        </span>
        <Tag text={completed ? "Hecho" : "En curso"} filled={!completed} />
      </div>
      {completed ? <p class="footnote">Sesión terminada: puedes corregirla; se guarda sola.</p> : null}

      {workout.exercises.map((exercise, index) => (
        <ExerciseCard
          key={exercise.key}
          index={index}
          exercise={exercise}
          store={store}
          profile={props.profile}
          session={session}
          unit={unit}
          texts={texts}
          errors={errors}
          setsByKey={setsByKey}
          onField={updateField}
        />
      ))}

      {finishError ? (
        <div class="error-box" role="alert" data-testid="finish-error">
          {finishError}
        </div>
      ) : null}
      <button class="primary-button finish-button" onClick={finish} data-testid="finish">
        ACABADO
      </button>
      <p class="footnote">Todo se guarda al momento en el iPhone, también sin conexión.</p>
    </Screen>
  );
}

function ExerciseCard(props: {
  index: number;
  exercise: ExerciseTemplate;
  store: SaludStore;
  profile: Profile;
  session: Session;
  unit: WeightUnit;
  texts: Record<string, RowText>;
  errors: Record<string, string>;
  setsByKey: Map<string, SetLog>;
  onField: (exerciseKey: string, setNumber: number, field: keyof RowText, value: string) => void;
}) {
  const { exercise, store, session, unit } = props;
  const usedAlternative = store.exerciseLog(session.id, exercise.key)?.usedAlternative ?? false;
  const previous = store.previousSets(props.profile.id, exercise.key, usedAlternative, session.id);
  const previousBySet = new Map(previous.map((set) => [set.setNumber, set]));
  const previousSession = previous[0] ? store.session(previous[0].sessionId) : undefined;
  const existingMax = Math.max(
    0,
    ...[...props.setsByKey.values()].filter((set) => set.exerciseKey === exercise.key).map((set) => set.setNumber),
  );
  const rowCount = Math.max(exercise.targets.length, existingMax);

  return (
    <Card class="exercise">
      <div class="row-between row-top">
        <div>
          {UPPER_BODY_GROUPS.has(exercise.muscleGroup) ? (
            <p class="exercise-group" data-testid="exercise-group">
              {MUSCLE_GROUP_LABELS[exercise.muscleGroup]}
            </p>
          ) : null}
          <h3 class="exercise-name">{exercise.name}</h3>
        </div>
        {exercise.intensityMethod ? <Tag text={INTENSITY_LABELS[exercise.intensityMethod]} /> : null}
      </div>
      {/* La nota de dolor ya la explica la casilla de la alternativa. */}
      {exercise.notes && !HIDDEN_NOTES.has(exercise.notes) && !(exercise.painAlternative && exercise.notes.toLowerCase().includes(exercise.painAlternative.toLowerCase())) ? (
        <p class="note one-line">ⓘ {SHORT_EXERCISE_NOTES[exercise.notes] ?? exercise.notes}</p>
      ) : null}
      {exercise.painAlternative ? (
        <label class="switch-row">
          <input
            type="checkbox"
            checked={usedAlternative}
            onChange={(event) => void store.setUsedAlternative(session.id, exercise.key, event.currentTarget.checked)}
            data-testid={`alternative-${props.index}`}
          />
          <span>Si duele: {exercise.painAlternative}</span>
        </label>
      ) : null}
      {previousSession ? (
        <p class="previous mono one-line" data-testid={`previous-${props.index}`}>
          Última vez ({formatTinyDay(new Date(previousSession.date))}): {previous.map((set) => describeSet(set, unit)).join(" · ")}
        </p>
      ) : null}

      {Array.from({ length: rowCount }, (_, offset) => offset + 1).map((setNumber) => {
        const key = rowKey(exercise.key, setNumber);
        const target = exercise.targets[setNumber - 1];
        const text = props.texts[key] ?? EMPTY_ROW;
        const done = props.setsByKey.get(key)?.completed ?? false;
        const previousSet = previousBySet.get(setNumber);
        const id = `${props.index}-${setNumber}`;
        return (
          <div class="set-block" key={key}>
            <div class={`set-row${done ? " set-done" : ""}`}>
              <div class="set-label mono">
                <strong>S{setNumber}</strong>
                <span class={target?.type === "restPause" ? "accent" : "muted"}>{target ? repsLabel(target, true) : "—"}</span>
              </div>
              <input
                class="num-input"
                inputMode="decimal"
                autoComplete="off"
                placeholder={previousSet?.weightKg != null ? formatNumber(round(fromKilograms(previousSet.weightKg, unit), 2)) : unit}
                value={text.weight}
                onInput={(event) => props.onField(exercise.key, setNumber, "weight", event.currentTarget.value)}
                aria-label={`Peso, serie ${setNumber}, en ${unit}`}
                data-testid={`weight-${id}`}
              />
              <input
                class="num-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder={previousSet?.reps != null ? String(previousSet.reps) : "reps"}
                value={text.reps}
                onInput={(event) => props.onField(exercise.key, setNumber, "reps", event.currentTarget.value)}
                aria-label={`Repeticiones, serie ${setNumber}`}
                data-testid={`reps-${id}`}
              />
            </div>
            {props.errors[key] ? <div class="set-error">{props.errors[key]}</div> : null}
          </div>
        );
      })}
    </Card>
  );
}
