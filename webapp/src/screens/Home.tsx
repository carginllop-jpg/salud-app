import { workoutByKey } from "../domain/catalog";
import { formatWeight } from "../domain/numbers";
import type { Profile } from "../domain/types";
import { useStore } from "../ui/context";
import { SectionLabel, Screen, Tile } from "../ui/components";
import { navigate } from "../ui/router";
import { InstallHint } from "./InstallHint";

export function Home(props: { profile: Profile }) {
  const store = useStore();
  const today = store.schedule(props.profile.id).find((day) => day.date.toDateString() === new Date().toDateString());
  const todayWorkout = today?.workoutKey ? workoutByKey(today.workoutKey) : undefined;
  const todayLabel = todayWorkout ? `Hoy: ${todayWorkout.title}${today?.status === "done" ? " ✓" : ""}` : "Registrar entrenamiento";
  const latest = store.metrics(props.profile.id).at(-1);
  const metricDue = store.metricReminderDue(props.profile.id);
  const backupDue = needsBackupReminder(store.settings.lastBackupAt, store.counts().sessions + store.counts().metrics);

  return (
    <Screen
      title={props.profile.name}
      hideTitle
      contentClass="home"
      onSwipeRight={() => void store.selectProfile(null)}
      swipeRightLabel="Cambiar de perfil"
      onSwipeLeft={() => navigate({ name: "settings" })}
      swipeLeftLabel="Ajustes"
    >
      <div class="home-header">
        <SectionLabel text="Perfil activo" dot />
        <div class="home-name">
          <span data-testid="profile-name">{props.profile.name}</span>
          <span aria-hidden="true">{props.profile.emoji}</span>
        </div>
      </div>
      <InstallHint />
      {backupDue ? (
        <a class="notice" href="#/settings">
          Hace tiempo que no guardas una copia de seguridad. Ve a Ajustes → Copia de seguridad.
        </a>
      ) : null}
      <div class="home-bottom">
      {metricDue ? (
        <a class="notice metric-reminder" href="#/progress" data-testid="metric-reminder">
          <span aria-hidden="true">⚖️</span>{" "}
          {latest ? "Han pasado 7 días: toca registrar peso y grasa de esta semana." : "Registra tu peso y grasa de esta semana."}
        </a>
      ) : null}
      <div class="stack home-tiles">
        <Tile
          title="ENTRENE"
          subtitle={todayLabel}
          icon="🏋️"
          href="#/training"
          testId="tile-training"
        />
        <Tile title="COMIDA" subtitle="Desayuno · comida · merienda · cena" icon="🍣" href="#/diet" testId="tile-diet" />
        <Tile
          title="EVOLUCIÓN"
          subtitle={latest ? `Último peso: ${formatWeight(latest.weightKg, store.settings.weightUnit, 1)}` : "Fuerza, volumen y peso corporal"}
          icon="📈"
          href="#/progress"
          testId="tile-progress"
        />
      </div>
      <p class="swipe-hint" aria-hidden="true">
        ← AJUSTES · PERFILES →
      </p>
      </div>
    </Screen>
  );
}

const BACKUP_REMINDER_DAYS = 30;

function needsBackupReminder(lastBackupAt: string | null, records: number): boolean {
  if (records < 5) return false;
  if (lastBackupAt === null) return true;
  return Date.now() - new Date(lastBackupAt).getTime() > BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}
