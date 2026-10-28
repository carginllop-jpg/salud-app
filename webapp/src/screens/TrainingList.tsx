import { weekPlan } from "../domain/catalog";
import { formatShortDay } from "../domain/dates";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Card, SectionLabel, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

const WEEK = weekPlan();

export function TrainingList(props: { profile: Profile }) {
  const store = useStore();
  const suggested = store.suggestedWorkoutKey(props.profile.id);
  const today = new Date().getDay();

  const open = (workoutKey: string) => {
    const session = store.openSession(props.profile.id, workoutKey);
    navigate({ name: "workout", sessionId: session.id });
  };

  return (
    <Screen title="ENTRENE" route={{ name: "training" }}>
      <SectionLabel text="Semana" dot />
      <div class="stack">
        {WEEK.map((day) => {
          const isToday = day.weekday === today;
          const activity = (
            <div class="activity mono">
              {day.activity.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </div>
          );

          if (!day.workout) {
            return (
              <div key={day.key} data-testid={`rest-${day.weekday}`} aria-label={`${day.name}: descanso`}>
                <Card class="rest-card">
                  <div class="row-between">
                    <span class="section-label">{day.name.toUpperCase()}</span>
                    {isToday ? <Tag text="Hoy" /> : null}
                  </div>
                  <div class="rest-title">DESCANSO</div>
                  {activity}
                </Card>
              </div>
            );
          }

          const workout = day.workout;
          const last = store.lastCompletedSession(props.profile.id, workout.key);
          const draft = store.draftSession(props.profile.id, workout.key);
          const isSuggested = workout.key === suggested;
          const lastText = last?.finishedAt ? ` · último: ${formatShortDay(new Date(last.finishedAt))}` : "";
          return (
            <button
              key={day.key}
              class="card-button"
              onClick={() => open(workout.key)}
              data-testid={`day-${workout.dayIndex}`}
              aria-label={`${day.name}, día ${workout.dayIndex}, ${workout.name}${isSuggested ? ", sugerido" : ""}`}
            >
              <Card highlighted={isSuggested}>
                <div class="row-between">
                  <span class="section-label">
                    {day.name.toUpperCase()} · DÍA {workout.dayIndex}
                  </span>
                  <span class="tags">
                    {isToday ? <Tag text="Hoy" /> : null}
                    {isSuggested ? <Tag text="Sugerido" filled /> : null}
                    {draft ? <Tag text="En curso" /> : null}
                  </span>
                </div>
                <div class="tile-title">{workout.name}</div>
                <div class="muted mono small">
                  {workout.exercises.length} ejercicios{lastText}
                </div>
                {activity}
              </Card>
            </button>
          );
        })}
      </div>
      <p class="footnote">Lo sugerido sigue al último entrenamiento hecho, aunque no coincida con el día de la semana.</p>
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
