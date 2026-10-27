import { TRAINING } from "../domain/catalog";
import { formatShortDay } from "../domain/dates";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Card, SectionLabel, Screen, Tag } from "../ui/components";
import { navigate } from "../ui/router";

export function TrainingList(props: { profile: Profile }) {
  const store = useStore();
  const suggested = store.suggestedWorkoutKey(props.profile.id);

  const open = (workoutKey: string) => {
    const session = store.openSession(props.profile.id, workoutKey);
    navigate({ name: "workout", sessionId: session.id });
  };

  return (
    <Screen title="ENTRENE" route={{ name: "training" }}>
      <SectionLabel text="Entrenamientos" dot />
      <div class="stack">
        {TRAINING.workouts.map((workout) => {
          const last = store.lastCompletedSession(props.profile.id, workout.key);
          const draft = store.draftSession(props.profile.id, workout.key);
          const isSuggested = workout.key === suggested;
          const lastText = last?.finishedAt ? ` · último: ${formatShortDay(new Date(last.finishedAt))}` : "";
          return (
            <button
              key={workout.key}
              class="card-button"
              onClick={() => open(workout.key)}
              data-testid={`day-${workout.dayIndex}`}
              aria-label={`Día ${workout.dayIndex}, ${workout.name}${isSuggested ? ", sugerido" : ""}`}
            >
              <Card highlighted={isSuggested}>
                <div class="row-between">
                  <span class="section-label">DÍA {workout.dayIndex}</span>
                  <span class="tags">
                    {isSuggested ? <Tag text="Sugerido" filled /> : null}
                    {draft ? <Tag text="En curso" /> : null}
                  </span>
                </div>
                <div class="tile-title">{workout.name}</div>
                <div class="muted mono">
                  {workout.exercises.length} ejercicios{lastText}
                </div>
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
