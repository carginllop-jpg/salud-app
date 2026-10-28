import { workoutByKey } from "../domain/catalog";
import { formatLongDay } from "../domain/dates";
import { formatWeight } from "../domain/numbers";
import { volume } from "../domain/progress";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { Empty, Screen } from "../ui/components";

export function History(props: { profile: Profile }) {
  const store = useStore();
  const sessions = store.completedSessions(props.profile.id);
  const unit = store.settings.weightUnit;

  const remove = (sessionId: string, title: string) => {
    if (window.confirm(`¿Borrar la sesión «${title}»? No se puede deshacer.`)) {
      void store.deleteSession(sessionId);
    }
  };

  return (
    <Screen title="Historial" route={{ name: "history" }}>
      {sessions.length === 0 ? (
        <Empty title="Sin sesiones completadas" message="Las sesiones finalizadas de este perfil aparecerán aquí." />
      ) : null}
      <ul class="list">
        {sessions.map((session) => {
          const title = workoutByKey(session.workoutKey)?.title ?? session.workoutKey;
          const sets = store.setsForSession(session.id).filter((set) => set.completed);
          const samples = sets.flatMap((set) =>
            set.weightKg !== null && set.reps !== null ? [{ weightKg: set.weightKg, reps: set.reps, isRestPause: false }] : [],
          );
          return (
            <li class="list-row" key={session.id}>
              <a class="list-main" href={`#/workout/${encodeURIComponent(session.id)}`}>
                <strong>{title}</strong>
                <span class="muted mono">{formatLongDay(new Date(session.date))}</span>
                <span class="muted mono">
                  {sets.length} series · volumen {formatWeight(volume(samples), unit, 0)}
                </span>
              </a>
              <button class="danger-link" onClick={() => remove(session.id, title)} aria-label={`Borrar ${title}`}>
                Borrar
              </button>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
