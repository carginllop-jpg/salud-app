import type { TargetedFocusEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { exercisePhoto, exerciseTips, INTENSITY_LABELS, MUSCLE_GROUP_LABELS, REST_WORKOUT_KEY, workoutByKey, type ExerciseTemplate } from "../domain/catalog";
import { dayKey, formatLongDay } from "../domain/dates";
import { editableNumber, fromKilograms, parseDecimal, parseInteger, round, toKilograms } from "../domain/numbers";
import { repsLabel } from "../domain/planning";
import type { Profile, Session, SetEntry, SetLog, WeightUnit } from "../domain/types";
import { validateWeightIncrease, ValidationError } from "../domain/validation";
import type { SaludStore } from "../data/store";
import { useStore } from "../ui/context";
import { Card, Empty, Screen, Tag } from "../ui/components";
import { closeSheetEntry, navigate, openSheetEntry } from "../ui/router";
import { RestTimerButtons } from "../ui/restTimer";
import { RestActivity } from "./RestActivity";

interface RowText {
  weight: string;
  reps: string;
}

const EMPTY_ROW: RowText = { weight: "", reps: "" };

/** Notas del plan que no se muestran como consejo: no aportan o repiten el método de intensidad. */
const HIDDEN_NOTES = new Set(["Trabajo pesado y analítico.", "RIR 0 (fallo)."]);

const rowKey = (exerciseKey: string, setNumber: number) => `${exerciseKey}|${setNumber}`;

/** Repeticiones que vienen puestas en una serie rest-pause, que no tiene un objetivo fijo. */
const REST_PAUSE_DEFAULT_REPS = 15;

/** Último toque en la página. El «OK» del teclado de iOS cierra el campo sin tocarla. */
let lastTouchAt = 0;
if (typeof window !== "undefined") {
  const touched = () => {
    lastTouchAt = Date.now();
  };
  window.addEventListener("touchstart", touched, { capture: true, passive: true });
  window.addEventListener("pointerdown", touched, { capture: true, passive: true });
}

/**
 * Tras anotar un peso o unas repeticiones, salta al siguiente campo: del peso a las repeticiones si están vacías y,
 * si no, al peso de la serie siguiente (o del ejercicio siguiente). En el último campo, cierra el teclado.
 */
function focusNextField(input: HTMLInputElement): void {
  const row = input.closest(".set-row");
  const rowWeight = row?.querySelector<HTMLInputElement>('input[data-field="weight"]') ?? null;
  const rowReps = row?.querySelector<HTMLInputElement>('input[data-field="reps"]') ?? null;
  if (input === rowWeight && rowReps && rowReps.value.trim() === "") {
    rowReps.focus();
    return;
  }
  const weights = [...document.querySelectorAll<HTMLInputElement>('input[data-field="weight"]')];
  const next = rowWeight ? weights[weights.indexOf(rowWeight) + 1] : undefined;
  if (next) next.focus();
  else input.blur();
}

/** «Intro» en un teclado físico o «OK» en el de iOS (cierra el campo sin tocar la página ni pasar a otro). */
function advanceOnEnter(event: KeyboardEvent): void {
  if (event.key !== "Enter") return;
  event.preventDefault();
  focusNextField(event.currentTarget as HTMLInputElement);
}

function advanceOnDone(event: FocusEvent): void {
  const input = event.currentTarget as HTMLInputElement;
  if (event.relatedTarget !== null || document.visibilityState !== "visible") return;
  if (Date.now() - lastTouchAt < 600 || input.value.trim() === "") return;
  focusNextField(input);
}

/**
 * Textos iniciales de cada serie: lo ya anotado en esta sesión y, si no hay nada, el máximo de repeticiones
 * de la serie (15 en 12–15), que queda anotado al poner el peso. Se puede cambiar.
 */
function initialTexts(store: SaludStore, session: Session, unit: WeightUnit): Record<string, RowText> {
  const texts: Record<string, RowText> = {};
  for (const exercise of workoutByKey(session.workoutKey)?.exercises ?? []) {
    for (const target of exercise.targets) {
      const reps = target.repsMax ?? target.repsMin ?? (target.type === "restPause" ? REST_PAUSE_DEFAULT_REPS : null);
      if (reps !== null) texts[rowKey(exercise.key, target.setNumber)] = { weight: "", reps: String(reps) };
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
  const [pendingSaves, setPendingSaves] = useState(0);
  // Orden de los ejercicios: los acabados van al final. Solo se recoloca al salir de una tarjeta,
  // para que no se mueva mientras se escribe.
  const [order, setOrder] = useState<string[]>(() => (session ? exerciseOrder(store, session) : []));

  const isRest = session?.workoutKey === REST_WORKOUT_KEY;
  const route = isRest ? { name: "rest", day: dayKey(new Date(session.date)) } as const : { name: "workout", sessionId: props.sessionId } as const;
  const workout = session ? workoutByKey(session.workoutKey) : undefined;
  if (!session || !workout || session.profileId !== props.profile.id) {
    return (
      <Screen title="Sesión" route={route}>
        <Empty title="Sesión no encontrada" message="Puede que se haya borrado." />
      </Screen>
    );
  }

  const setsByKey = new Map(store.setsForSession(session.id).map((set) => [rowKey(set.exerciseKey, set.setNumber), set]));
  const settle = () => setOrder(exerciseOrder(store, session));
  const percent = sessionPercent(workout.exercises, setsByKey);

  const updateField = (exerciseKey: string, setNumber: number, field: keyof RowText, value: string) => {
    const key = rowKey(exerciseKey, setNumber);
    const next = { ...(texts[key] ?? EMPTY_ROW), [field]: value };
    setTexts((all) => ({ ...all, [key]: next }));
    try {
      const entry = parseRow(next, unit);
      if (field === "weight" && entry.weightKg !== null && session.workoutKey !== REST_WORKOUT_KEY) {
        const usedAlternative = store.exerciseLog(session.id, exerciseKey)?.usedAlternative ?? false;
        const previous = store.previousSets(session.profileId, exerciseKey, usedAlternative, session.id);
        validateWeightIncrease(entry.weightKg, previous.flatMap((set) => (set.weightKg === null ? [] : [set.weightKg])), unit);
      }
      const pendingSave = store.saveSet(session.id, exerciseKey, setNumber, entry);
      if (isRest) {
        setPendingSaves((count) => count + 1);
        void pendingSave.finally(() => setPendingSaves((count) => count - 1));
      }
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
    <Screen
      title={workout.title}
      route={route}
      subheader={isRest ? undefined : <RestTimerButtons />}
      titleAside={
        <span class="session-percent" data-testid="session-percent">
          {percent} %
        </span>
      }
    >
      <div class="row-between">
        <span class="section-label">
          {completed ? null : <span class="dot" aria-hidden="true" />}
          {formatLongDay(new Date(session.date))}
        </span>
        <Tag text={completed ? "Hecho" : isRest ? "Descanso" : "En curso"} filled={!completed && !isRest} />
      </div>
      {completed ? <p class="footnote">Sesión terminada: puedes corregirla; se guarda sola.</p> : null}

      {isRest ? <p class="footnote">3 series por ejercicio · 2–3 veces por semana. Movimiento lento y controlado.</p> : null}
      {isRest ? <p class="footnote" role="status" aria-live="polite" data-testid="rest-save-state">{store.saveError ? "No se ha podido guardar" : pendingSaves > 0 ? "Guardando…" : "Guardado"}</p> : null}

      {order.flatMap((key) => {
        const index = workout.exercises.findIndex((exercise) => exercise.key === key);
        const exercise = workout.exercises[index];
        return exercise ? [{ exercise, index }] : [];
      }).map(({ exercise, index }) => (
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
          onSettle={settle}
        />
      ))}

      {isRest ? <RestActivity /> : null}

      {finishError ? (
        <div class="error-box" role="alert" data-testid="finish-error">
          {finishError}
        </div>
      ) : null}
      <button class="primary-button finish-button" onClick={finish} data-testid="finish">
        ACABADO
      </button>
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
  onSettle: () => void;
}) {
  const { exercise, store, session, unit } = props;
  const usedAlternative = store.exerciseLog(session.id, exercise.key)?.usedAlternative ?? false;
  const previous = store.previousSets(props.profile.id, exercise.key, usedAlternative, session.id);
  const previousBySet = new Map(previous.map((set) => [set.setNumber, set]));
  const existingMax = Math.max(
    0,
    ...[...props.setsByKey.values()].filter((set) => set.exerciseKey === exercise.key).map((set) => set.setNumber),
  );
  const rowCount = Math.max(exercise.targets.length, existingMax);
  const [showInfo, setShowInfo] = useState(false);
  // Al salir de la tarjeta (a otra o fuera), los ejercicios acabados se van al final.
  const leave = (event: TargetedFocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    if (!next || !event.currentTarget.contains(next)) props.onSettle();
  };

  return (
    <div onFocusOut={leave} data-testid={`card-${props.index}`}>
      <Card class="exercise">
      <div class="row-between row-top">
        <div>
          <p class="exercise-group" data-testid="exercise-group">
            {MUSCLE_GROUP_LABELS[exercise.muscleGroup]}
          </p>
          <h3 class="exercise-name">{exercise.name}</h3>
        </div>
        <button class="info-button" onClick={() => setShowInfo(true)} aria-label={`Cómo se hace: ${exercise.name}`} data-testid={`${session.workoutKey === REST_WORKOUT_KEY ? "rest-info" : "info"}-${props.index}`}>
          <span aria-hidden="true">i</span>
        </button>
      </div>
      {showInfo ? (
        <ExerciseInfo exercise={exercise} onClose={() => setShowInfo(false)} />
      ) : null}

      <div class="set-row set-head mono" aria-hidden="true">
        <span />
        <span>ANTERIOR</span>
        <span>HOY ({unit.toUpperCase()})</span>
        <span>REPS</span>
      </div>
      {Array.from({ length: rowCount }, (_, offset) => offset + 1).map((setNumber) => {
        const key = rowKey(exercise.key, setNumber);
        const target = exercise.targets[setNumber - 1];
        const text = props.texts[key] ?? EMPTY_ROW;
        const done = props.setsByKey.get(key)?.completed ?? false;
        const previousSet = previousBySet.get(setNumber);
        const previousWeight =
          previousSet?.weightKg != null ? editableNumber(round(fromKilograms(previousSet.weightKg, unit), 2)) : null;
        const id = `${props.index}-${setNumber}`;
        return (
          <div class="set-block" key={key}>
            <div class={`set-row${done ? " set-done" : ""}`}>
              <div class="set-label mono">
                <strong>S{setNumber}</strong>
                <span class={target?.type === "restPause" ? "accent" : "muted"}>{target ? repsLabel(target, true) : "—"}</span>
              </div>
              <button
                class={`previous-weight mono${previousWeight !== null && text.weight === previousWeight ? " previous-used" : ""}`}
                disabled={previousWeight === null}
                onClick={() => {
                  if (previousWeight === null) return;
                  props.onField(exercise.key, setNumber, "weight", previousWeight);
                  props.onSettle();
                }}
                aria-label={
                  previousWeight === null
                    ? `Sin peso anterior, serie ${setNumber}`
                    : `Usar el peso anterior, ${previousWeight} ${unit}, serie ${setNumber}`
                }
                data-testid={`previous-${id}`}
              >
                {previousWeight ?? "—"}
              </button>
              <input
                class="num-input"
                inputMode="decimal"
                autoComplete="off"
                placeholder={unit}
                value={text.weight}
                onInput={(event) => props.onField(exercise.key, setNumber, "weight", event.currentTarget.value)}
                onKeyDown={advanceOnEnter}
                onBlur={advanceOnDone}
                enterKeyHint="next"
                data-field="weight"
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
                onKeyDown={advanceOnEnter}
                onBlur={advanceOnDone}
                enterKeyHint="next"
                data-field="reps"
                aria-label={`Repeticiones, serie ${setNumber}`}
                data-testid={`reps-${id}`}
              />
            </div>
            {props.errors[key] ? <div class="set-error">{props.errors[key]}</div> : null}
          </div>
        );
      })}
      </Card>
    </div>
  );
}

/** Acabado: todas las series del plan con peso y repeticiones. */
function exerciseDone(exercise: ExerciseTemplate, setsByKey: Map<string, SetLog>): boolean {
  return exercise.targets.every((target) => setsByKey.get(rowKey(exercise.key, target.setNumber))?.completed === true);
}

/** Claves de los ejercicios en el orden del plan, con los acabados al final. */
function exerciseOrder(store: SaludStore, session: Session): string[] {
  const exercises = workoutByKey(session.workoutKey)?.exercises ?? [];
  const setsByKey = new Map(store.setsForSession(session.id).map((set) => [rowKey(set.exerciseKey, set.setNumber), set]));
  const done = (exercise: ExerciseTemplate) => exerciseDone(exercise, setsByKey);
  return [...exercises.filter((exercise) => !done(exercise)), ...exercises.filter(done)].map((exercise) => exercise.key);
}

/** Porcentaje de series del plan ya anotadas con peso y repeticiones. */
function sessionPercent(exercises: readonly ExerciseTemplate[], setsByKey: Map<string, SetLog>): number {
  const targets = exercises.flatMap((exercise) => exercise.targets.map((target) => rowKey(exercise.key, target.setNumber)));
  if (targets.length === 0) return 0;
  const done = targets.filter((key) => setsByKey.get(key)?.completed === true).length;
  return Math.round((done / targets.length) * 100);
}

/**
 * Hoja de «i»: el GIF de cómo se hace y solo consejos. El método de intensidad y las notas de técnica del plan
 * se suman a las claves de técnica; las notas que mandan a otra máquina (alternativa si duele) no se muestran.
 */
export function ExerciseInfo(props: { exercise: Pick<ExerciseTemplate, "key" | "name" | "intensityMethod" | "notes" | "painAlternative"> & { muscleGroup: ExerciseTemplate["muscleGroup"] | "abdomen" }; onClose: () => void }) {
  const { exercise } = props;
  const photo = exercisePhoto(exercise.key);
  const note = exercise.notes && !HIDDEN_NOTES.has(exercise.notes) && !exercise.painAlternative ? exercise.notes : null;
  const tips = [
    ...(exercise.intensityMethod ? [`Método: ${INTENSITY_LABELS[exercise.intensityMethod]}.`] : []),
    ...(note ? [note] : []),
    ...exerciseTips(exercise.key),
  ];
  const [photoLoaded, setPhotoLoaded] = useState(false);
  // El gesto de volver de iOS (desde el borde) retrocede en el historial: con una entrada propia, solo cierra
  // esta hoja y deja en la sesión. Al cerrarla de otra forma se quita esa entrada.
  const [onClose] = useState(() => props.onClose);
  useEffect(() => openSheetEntry(onClose), []);
  const close = () => closeSheetEntry(onClose);
  // Deslizar a la derecha (volver) cierra la hoja y deja en el entrenamiento, sin salir a ENTRENE.
  const [swipeStart, setSwipeStart] = useState<{ x: number; y: number } | null>(null);
  const endSwipe = (x: number, y: number) => {
    if (!swipeStart) return;
    const dx = x - swipeStart.x;
    const dy = Math.abs(y - swipeStart.y);
    setSwipeStart(null);
    if (dx > 70 && dx > dy * 1.5) close();
  };
  return (
    <div
      class="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={exercise.name}
      onClick={close}
      onPointerDown={(event) => setSwipeStart({ x: event.clientX, y: event.clientY })}
      onPointerUp={(event) => endSwipe(event.clientX, event.clientY)}
      onPointerCancel={() => setSwipeStart(null)}
      data-own-swipe
      data-testid="exercise-info"
    >
      <div class="sheet" onClick={(event) => event.stopPropagation()}>
        <div>
          <p class="exercise-group">{exercise.muscleGroup === "abdomen" ? "Abdomen" : MUSCLE_GROUP_LABELS[exercise.muscleGroup]}</p>
          <h3 class="exercise-name">{exercise.name}</h3>
        </div>
        {photo ? (
          <div class="exercise-photo-box">
            {/* El GIF se descarga la primera vez que se abre: mientras tanto, «Cargando imagen…». */}
            {photoLoaded ? null : (
              <p class="photo-loading" data-testid="photo-loading">
                Cargando imagen
                <span class="loading-dots" aria-hidden="true">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </p>
            )}
            <img
              class={`exercise-photo${photoLoaded ? "" : " photo-pending"}`}
              src={photo}
              alt={`Cómo se hace: ${exercise.name}`}
              onLoad={() => setPhotoLoaded(true)}
            />
          </div>
        ) : null}
        {tips.length > 0 ? (
          <ul class="exercise-tips" data-testid="exercise-tips">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        ) : null}
        <button class="secondary-button" onClick={close}>
          Cerrar
        </button>
      </div>
    </div>
  );
}
