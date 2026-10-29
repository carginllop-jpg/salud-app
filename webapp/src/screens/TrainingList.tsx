import { useEffect, useRef } from "preact/hooks";
import { weekPlan, workoutByKey } from "../domain/catalog";
import { dayKey, formatShortDay } from "../domain/dates";
import type { ScheduleDay } from "../domain/schedule";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Card, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

const WEEK = weekPlan();
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const TRAINING_ACTIVITY = WEEK.find((day) => day.workout)?.activity ?? [];
const REST_ACTIVITY = WEEK.find((day) => !day.workout)?.activity ?? [];

export function TrainingList(props: { profile: Profile }) {
  const store = useStore();
  const schedule = store.schedule(props.profile.id);
  const current = store.currentWorkoutKey(props.profile.id);
  const list = useRef<HTMLDivElement>(null);

  // HOY queda a media pantalla, al alcance del pulgar, con los dos días anteriores encima.
  useEffect(() => {
    list.current?.querySelector("[data-today]")?.scrollIntoView({ block: "center" });
  }, []);

  const openToday = (workoutKey: string) => {
    const session = store.openSession(props.profile.id, workoutKey);
    navigate({ name: "workout", sessionId: session.id });
  };

  const open = (day: ScheduleDay) => {
    if (day.sessionId) navigate({ name: "workout", sessionId: day.sessionId });
    else if (day.workoutKey) openToday(day.workoutKey);
  };

  const activity = (lines: string[]) => (
    <div class="activity mono">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  );

  return (
    <Screen title="ENTRENE" route={{ name: "training" }}>
      <div class="stack" ref={list}>
        {schedule.map((day) => {
          const name = DAY_NAMES[day.weekday] ?? "";
          const isToday = day.status === "today" || (day.status === "done" && day.date.toDateString() === new Date().toDateString());
          const workout = day.workoutKey ? workoutByKey(day.workoutKey) : undefined;
          const testDay = `${day.weekday}`;

          if (!workout) {
            return (
              <button key={testDay} class="card-button" onClick={() => navigate({ name: "rest", day: dayKey(day.date) })} data-testid={`rest-${testDay}`} data-today={isToday || undefined} aria-label={`${name}: descanso, abdomen y cardio`}>
                <Card class="rest-card" highlighted={isToday}>
                  <div class="row-between">
                    <span class="section-label">{name.toUpperCase()}</span>
                    {isToday ? <Tag text="Hoy" /> : null}
                  </div>
                  <div class="rest-title">DESCANSO</div>
                  <div class="muted mono small">Abdomen y cardio · ver rutina</div>
                  {activity(REST_ACTIVITY)}
                </Card>
              </button>
            );
          }

          const done = day.status === "done";
          const past = day.status === "past";
          const pending = day.status === "today";
          const inProgress = pending && current === workout.key;
          const last = store.lastCompletedSession(props.profile.id, workout.key);
          const detail = done
            ? `${workout.exercises.length} ejercicios · hecho`
            : past
              ? `${workout.exercises.length} ejercicios · sin registrar`
            : `${workout.exercises.length} ejercicios${last?.finishedAt ? ` · último: ${formatShortDay(new Date(last.finishedAt))}` : ""}`;
          return (
            <button
              key={testDay}
              class="card-button"
              onClick={() => open(day)}
              data-testid={`day-${testDay}`}
              data-today={isToday || undefined}
              data-workout={workout.dayIndex}
              aria-label={`${name}, ${workout.name}${done ? ", hecho" : ""}${inProgress ? ", en curso" : ""}`}
            >
              {/* Hoy siempre lleva el borde de resaltado; la etiqueta HOY solo si no hay EN CURSO ni HECHO. */}
              <Card highlighted={isToday} class={done || past ? "done-card" : undefined}>
                <div class="row-between">
                  <span class="section-label">
                    {name.toUpperCase()} · DÍA {workout.dayIndex}
                  </span>
                  <span class="tags">
                    {inProgress ? <Tag text="En curso" /> : null}
                    {done ? <Tag text="✓ Hecho" /> : null}
                    {isToday && !inProgress && !done ? <Tag text="Hoy" filled={pending} /> : null}
                  </span>
                </div>
                <div class="tile-title">{workout.name}</div>
                <div class="muted mono small">{detail}</div>
                {done || past ? null : activity(TRAINING_ACTIVITY)}
              </Card>
            </button>
          );
        })}
      </div>
      <div class="button-row">
        <a class="secondary-button" href="#/history" data-testid="open-history">
          Historial
        </a>
        <a class="secondary-button" href="#/methods">
          Métodos
        </a>
      </div>
    </Screen>
  );
}
