import { useState } from "preact/hooks";
import { INTENSITY_LABELS, MUSCLE_GROUP_LABELS, workoutByKey, type ExerciseTemplate } from "../domain/catalog";
import { formatDayTime, formatShortDay } from "../domain/dates";
import { editableNumber, formatNumber, fromKilograms, parseDecimal, parseInteger, round, toKilograms } from "../domain/numbers";
import { repsLabel, targetSummary } from "../domain/planning";
import type { Profile, Session, SetEntry, SetLog, WeightUnit } from "../domain/types";
import { ValidationError } from "../domain/validation";
import type { SaludStore } from "../data/store";
import { useStore } from "../ui/context";
import { Card, Empty, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

interface RowText {
  weight: string;
  reps: string;
  rir: string;
}

const rowKey = (exerciseKey: string, setNumber: number) => `${exerciseKey}|${setNumber}`;

function initialTexts(store: SaludStore, session: Session, unit: WeightUnit): Record<string, RowText> {
  const texts: Record<string, RowText> = {};
  for (const set of store.setsForSession(session.id)) {
    texts[rowKey(set.exerciseKey, set.setNumber)] = {
      weight: set.weightKg === null ? "" : editableNumber(fromKilograms(set.weightKg, unit)),
      reps: set.reps === null ? "" : String(set.reps),
      rir: set.rir === null ? "" : String(set.rir),
    };
  }
  return texts;
}

function describeSet(set: SetLog, unit: WeightUnit): string {
  const weight = set.weightKg === null ? "—" : formatNumber(round(fromKilograms(set.weightKg, unit), 2));
  return `${weight}×${set.reps ?? "—"}`;
}

/** Convierte los textos de una fila en valores; lanza ValidationError si alguno no es un número. */
function parseRow(text: RowText, completed: boolean, unit: WeightUnit): SetEntry {
  const parse = <T,>(value: string, parser: (value: string) => T | null): T | null => {
    if (value.trim() === "") return null;
    const parsed = parser(value);
    if (parsed === null) throw new ValidationError("Número no válido.");
    return parsed;
  };
  const weight = parse(text.weight, (value) => parseDecimal(value));
  return {
    weightKg: weight === null ? null : toKilograms(weight, unit),
    reps: parse(text.reps, parseInteger),
    rir: parse(text.rir, parseInteger),
    completed,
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

  const save = (exerciseKey: string, setNumber: number, text: RowText, completed: boolean) => {
    const key = rowKey(exerciseKey, setNumber);
    try {
      void store.saveSet(session.id, exerciseKey, setNumber, parseRow(text, completed, unit));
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

  const updateField = (exerciseKey: string, setNumber: number, field: keyof RowText, value: string) => {
    const key = rowKey(exerciseKey, setNumber);
    const current = texts[key] ?? { weight: "", reps: "", rir: "" };
    const next = { ...current, [field]: value };
    setTexts((all) => ({ ...all, [key]: next }));
    save(exerciseKey, setNumber, next, setsByKey.get(key)?.completed ?? false);
  };

  const toggleCompleted = (exerciseKey: string, setNumber: number) => {
    const key = rowKey(exerciseKey, setNumber);
    save(exerciseKey, setNumber, texts[key] ?? { weight: "", reps: "", rir: "" }, !(setsByKey.get(key)?.completed ?? false));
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
          {formatDayTime(new Date(session.date)).toUpperCase()}
        </span>
        <Tag text={completed ? "Completado" : "En curso"} filled={!completed} />
      </div>
      {completed ? <p class="footnote">Sesión completada: puedes corregirla y los cambios se guardan solos.</p> : null}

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
          onToggle={toggleCompleted}
        />
      ))}

      {finishError ? (
        <div class="error-box" role="alert" data-testid="finish-error">
          {finishError}
        </div>
      ) : null}
      <button class="primary-button" onClick={finish} data-testid="finish">
        {completed ? "Guardar y volver" : "Finalizar entrenamiento"}
      </button>
      <p class="footnote">Cada cambio se guarda al momento en el iPhone, también sin conexión.</p>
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
  onToggle: (exerciseKey: string, setNumber: number) => void;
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
      <div class="row-between">
        <h3 class="exercise-name">{exercise.name}</h3>
        {exercise.intensityMethod ? <Tag text={INTENSITY_LABELS[exercise.intensityMethod]} /> : null}
      </div>
      <div class="muted mono">
        {MUSCLE_GROUP_LABELS[exercise.muscleGroup].toUpperCase()} · {targetSummary(exercise.targets)}
      </div>
      {exercise.notes ? <p class="note">ⓘ {exercise.notes}</p> : null}
      {exercise.painAlternative ? (
        <label class="switch-row">
          <input
            type="checkbox"
            checked={usedAlternative}
            onChange={(event) => void store.setUsedAlternative(session.id, exercise.key, event.currentTarget.checked)}
            data-testid={`alternative-${props.index}`}
          />
          <span>Usar alternativa: {exercise.painAlternative}</span>
        </label>
      ) : null}
      <p class={previousSession ? "previous mono" : "footnote"} data-testid={`previous-${props.index}`}>
        {previousSession
          ? `Última vez (${formatShortDay(new Date(previousSession.date))}): ${previous.map((set) => describeSet(set, unit)).join(" · ")}`
          : "Sin registros anteriores de este perfil."}
      </p>

      <div class="set-header mono" aria-hidden="true">
        <span>SERIE</span>
        <span>{unit.toUpperCase()}</span>
        <span>REPS</span>
        <span>RIR</span>
        <span>OK</span>
      </div>
      {Array.from({ length: rowCount }, (_, offset) => offset + 1).map((setNumber) => {
        const key = rowKey(exercise.key, setNumber);
        const target = exercise.targets[setNumber - 1];
        const text = props.texts[key] ?? { weight: "", reps: "", rir: "" };
        const done = props.setsByKey.get(key)?.completed ?? false;
        const previousSet = previousBySet.get(setNumber);
        const id = `${props.index}-${setNumber}`;
        return (
          <div class="set-block" key={key}>
            <div class="set-row">
              <div class="set-label mono">
                <strong>S{setNumber}</strong>
                <span class={target?.type === "restPause" ? "accent" : "muted"}>{target ? repsLabel(target) : "—"}</span>
              </div>
              <input
                class="num-input"
                inputMode="decimal"
                autoComplete="off"
                placeholder={unit}
                value={text.weight}
                onInput={(event) => props.onField(exercise.key, setNumber, "weight", event.currentTarget.value)}
                aria-label={`Peso, serie ${setNumber}, en ${unit}`}
                data-testid={`weight-${id}`}
              />
              <input
                class="num-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder="reps"
                value={text.reps}
                onInput={(event) => props.onField(exercise.key, setNumber, "reps", event.currentTarget.value)}
                aria-label={`Repeticiones, serie ${setNumber}`}
                data-testid={`reps-${id}`}
              />
              <input
                class="num-input"
                inputMode="numeric"
                autoComplete="off"
                placeholder={target?.targetRIR !== null && target?.targetRIR !== undefined ? `RIR ${target.targetRIR}` : "RIR"}
                value={text.rir}
                onInput={(event) => props.onField(exercise.key, setNumber, "rir", event.currentTarget.value)}
                aria-label={`RIR opcional, serie ${setNumber}`}
                data-testid={`rir-${id}`}
              />
              <button
                class={`check${done ? " check-done" : ""}`}
                onClick={() => props.onToggle(exercise.key, setNumber)}
                aria-pressed={done}
                aria-label={`Serie ${setNumber} completada`}
                data-testid={`done-${id}`}
              >
                {done ? "✓" : ""}
              </button>
            </div>
            {previousSet ? (
              <div class="set-previous mono" data-testid={`prev-${id}`}>
                Anterior: {describeSet(previousSet, unit)}
              </div>
            ) : null}
            {props.errors[key] ? <div class="set-error">{props.errors[key]}</div> : null}
          </div>
        );
      })}
    </Card>
  );
}
