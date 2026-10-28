import { TRAINING, weekPlan, workoutByKey } from "../domain/catalog";
import { formatShortDay } from "../domain/dates";
import { buildWeekSchedule, type ScheduleDay } from "../domain/schedule";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Card, SectionLabel, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

const WEEK = weekPlan();
const PATTERN = WEEK.map((day) => day.workout?.key ?? null);
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const TRAINING_ACTIVITY = WEEK.find((day) => day.workout)?.activity ?? [];
const REST_ACTIVITY = WEEK.find((day) => !day.workout)?.activity ?? [];

export function TrainingList(props: { profile: Profile }) {
  const store = useStore();
  const suggested = store.suggestedWorkoutKey(props.profile.id);
  const completed = store.completedSessions(props.profile.id).map((session) => ({
    sessionId: session.id,
    workoutKey: session.workoutKey,
    date: new Date(session.date),
  }));
  const schedule = buildWeekSchedule(new Date(), PATTERN, completed);

  // SUGERIDO y EN CURSO se marcan en la primera aparición desde hoy de cada entrenamiento.
  const upcoming = (day: ScheduleDay) => day.status === "today" || day.status === "planned";
  const firstUpcoming = (key: string) => schedule.find((day) => upcoming(day) && day.workoutKey === key);
  const suggestedDay = suggested ? firstUpcoming(suggested) : undefined;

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
      <SectionLabel text="Esta semana" dot />
      <div class="stack">
        {schedule.map((day) => {
          const name = DAY_NAMES[day.weekday] ?? "";
          const isToday = day.status === "today" || (day.status === "done" && day.date.toDateString() === new Date().toDateString());
          const workout = day.workoutKey ? workoutByKey(day.workoutKey) : undefined;
          const testDay = `${day.weekday}`;

          if (!workout) {
            const past = day.status === "past";
            return (
              <div key={testDay} data-testid={`rest-${testDay}`} aria-label={`${name}: ${past ? "sin entreno" : "descanso"}`}>
                <Card class="rest-card">
                  <div class="row-between">
                    <span class="section-label">{name.toUpperCase()}</span>
                    {isToday ? <Tag text="Hoy" /> : null}
                  </div>
                  <div class="rest-title">DESCANSO</div>
                  {past ? null : activity(REST_ACTIVITY)}
                </Card>
              </div>
            );
          }

          const done = day.status === "done";
          const isSuggested = !done && suggestedDay === day;
          const inProgress = !done && firstUpcoming(workout.key) === day && store.hasDraftWithData(props.profile.id, workout.key);
          const last = store.lastCompletedSession(props.profile.id, workout.key);
          const detail = done
            ? `${workout.exercises.length} ejercicios · hecho`
            : `${workout.exercises.length} ejercicios${last?.finishedAt ? ` · último: ${formatShortDay(new Date(last.finishedAt))}` : ""}`;
          return (
            <button
              key={testDay}
              class="card-button"
              onClick={() => open(day)}
              data-testid={`day-${testDay}`}
              data-workout={workout.dayIndex}
              aria-label={`${name}, ${workout.name}${done ? ", hecho" : ""}${isSuggested ? ", sugerido" : ""}`}
            >
              <Card highlighted={isSuggested} class={done ? "done-card" : undefined}>
                <div class="row-between">
                  <span class="section-label">
                    {name.toUpperCase()} · DÍA {workout.dayIndex}
                  </span>
                  <span class="tags">
                    {isToday ? <Tag text="Hoy" /> : null}
                    {done ? <Tag text="✓ Hecho" /> : null}
                    {isSuggested ? <Tag text="Sugerido" filled /> : null}
                    {inProgress ? <Tag text="En curso" /> : null}
                  </span>
                </div>
                <div class="tile-title">{workout.name}</div>
                <div class="muted mono small">{detail}</div>
                {done ? null : activity(TRAINING_ACTIVITY)}
              </Card>
            </button>
          );
        })}
      </div>
      <p class="footnote">La semana se reorganiza a partir del último entrenamiento hecho. Para hacer otro hoy:</p>
      <div class="other-workouts">
        {TRAINING.workouts.map((workout) => (
          <button key={workout.key} class="chip" onClick={() => openToday(workout.key)} data-testid={`other-${workout.dayIndex}`}>
            {workout.name}
          </button>
        ))}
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
