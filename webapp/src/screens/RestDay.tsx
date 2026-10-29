import { useState } from "preact/hooks";
import { TRAINING, REST_DAY_ACTIVITY } from "../domain/catalog";
import { dateFromDayKey, formatLongDay } from "../domain/dates";
import { Card, Screen, SectionLabel, Tag } from "../ui/components";
import { ExerciseInfo } from "./Workout";

/** Rutina facilitada por el usuario; la captura no fija un número de series. */
export const REST_EXERCISES = [
  { key: "rest.crunch-maquina-abdominal", name: "Crunch en máquina abdominal", reps: "10–12", notes: "Con carga. Hazlo despacio, redondeando la espalda y sin tirar de los brazos. Como alternativa, crunch con cuerda en polea alta." },
  { key: "rest.crunch-declinado-disco", name: "Crunch declinado con disco", reps: "12–15", notes: "Sujeta el disco en el pecho. Controla el movimiento y mantén la tensión todo el tiempo." },
  { key: "rest.crunch-inverso", name: "Crunch inverso", reps: "12–15", notes: "En banco o en el suelo. Sube la pelvis lentamente, sin impulso; el abdomen hace el trabajo." },
] as const;

export function RestDay(props: { day: string }) {
  const [selected, setSelected] = useState<(typeof REST_EXERCISES)[number] | null>(null);
  const cardio = TRAINING.activity.find((item) => item.key === "activity.cardio-liss");
  return (
    <Screen title="Abdomen y cardio" route={{ name: "rest", day: props.day }}>
      <div class="row-between">
        <span class="section-label">{formatLongDay(dateFromDayKey(props.day))}</span>
        <Tag text="Descanso" />
      </div>
      <SectionLabel text="Abdomen" />
      <p class="footnote">2–3 veces por semana. Movimiento lento y controlado.</p>
      {REST_EXERCISES.map((exercise, index) => (
        <Card key={exercise.key} class="exercise">
          <div class="row-between row-top">
            <div>
              <p class="exercise-group">Abdomen</p>
              <h3 class="exercise-name">{exercise.name}</h3>
            </div>
            <button class="info-button" onClick={() => setSelected(exercise)} aria-label={`Cómo se hace: ${exercise.name}`} data-testid={`rest-info-${index}`}><span aria-hidden="true">i</span></button>
          </div>
          <p class="mono strong">{exercise.reps} repeticiones</p>
          <p>{exercise.notes}</p>
        </Card>
      ))}
      <SectionLabel text="Cardio" />
      {cardio ? <Card><h3 class="exercise-name">{cardio.title}</h3><p class="mono strong">{cardio.value?.replace(/\s+en día de entrenamiento$/, "")}</p>{cardio.body ? <p>{cardio.body}</p> : null}</Card> : null}
      <Card><h3 class="exercise-name">Pasos del día</h3><p class="mono">{REST_DAY_ACTIVITY}</p></Card>
      {selected ? <ExerciseInfo key={selected.key} exercise={{ ...selected, muscleGroup: "abdomen", intensityMethod: null, painAlternative: null }} onClose={() => setSelected(null)} /> : null}
    </Screen>
  );
}
