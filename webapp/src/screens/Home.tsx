import { DIET, workoutByKey } from "../domain/catalog";
import { mealKeyForTime } from "../domain/planning";
import { formatNumber, formatWeight } from "../domain/numbers";
import { periodStart, seals, weeklyTotalVolume } from "../domain/progress";
import type { Profile } from "../domain/types";
import { WeeklyBarChart } from "../ui/charts";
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
  const mealKey = mealKeyForTime(new Date());
  const mealName = DIET.meals.find((meal) => meal.key === mealKey)?.name ?? mealKey;
  const currentMeal = mealName.charAt(0).toUpperCase() + mealName.slice(1).toLowerCase();

  return (
    <Screen
      title={props.profile.name}
      hideTitle
      contentClass="home"
      onSwipeLeft={() => navigate({ name: "training" })}
      swipeLeftLabel="ENTRENE"
      onSwipeRight={() => navigate({ name: "diet" })}
      swipeRightLabel="COMIDA"
    >
      <div class="home-header-row">
        <div class="home-header">
          <SectionLabel text="Perfil activo" dot />
          <div class="home-name">
            <span data-testid="profile-name">{props.profile.name}</span>
            <span aria-hidden="true">{props.profile.emoji}</span>
          </div>
        </div>
        {/* Ajustes, con el engranaje de arriba a la derecha. */}
        <a class="settings-gear" href="#/settings" aria-label="Ajustes" data-testid="open-settings">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            {/* Engranaje de 8 dientes iguales, relleno y con agujero central. */}
            <path
              d="M9.76,3.70 L10.18,0.95 L13.82,0.95 L14.24,3.70 L16.28,4.54 L18.53,2.90 L21.10,5.47 L19.46,7.72 L20.30,9.76 L23.05,10.18 L23.05,13.82 L20.30,14.24 L19.46,16.28 L21.10,18.53 L18.53,21.10 L16.28,19.46 L14.24,20.30 L13.82,23.05 L10.18,23.05 L9.76,20.30 L7.72,19.46 L5.47,21.10 L2.90,18.53 L4.54,16.28 L3.70,14.24 L0.95,13.82 L0.95,10.18 L3.70,9.76 L4.54,7.72 L2.90,5.47 L5.47,2.90 L7.72,4.54 Z M15.4,12 A3.4,3.4 0 1 0 8.6,12 A3.4,3.4 0 1 0 15.4,12 Z"
              fill="currentColor"
              fill-rule="evenodd"
              stroke="currentColor"
              stroke-width="1.2"
              stroke-linejoin="round"
            />
          </svg>
        </a>
      </div>
      <WeeklySeals profile={props.profile} />
      <InstallHint />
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
          icon="🏋🏻"
          href="#/training"
          testId="tile-training"
        />
        <Tile title="COMIDA" subtitle={`Ahora: ${currentMeal}`} icon="🍣" href="#/diet" testId="tile-diet" />
        <Tile
          title="EVOLUCIÓN"
          subtitle={latest ? `Último peso: ${formatWeight(latest.weightKg, store.settings.weightUnit, 1)}` : "Fuerza, volumen y peso corporal"}
          icon="💪🏻"
          href="#/progress"
          testId="tile-progress"
        />
      </div>
      <p class="swipe-hint" aria-hidden="true">
        ← ENTRENE · COMIDA →
      </p>
      </div>
    </Screen>
  );
}

const CHART_WEEKS = 12;
/** La gráfica de inicio aparece al cumplir un mes: al menos 4 semanas con entrenos registrados. */
const MIN_WEEKS_WITH_DATA = 4;

/** Total levantado por semana, en focas, de las últimas 12 semanas. */
function WeeklySeals(props: { profile: Profile }) {
  const store = useStore();
  const now = new Date();
  const sealKg = store.settings.sealEquivalentKg;
  const records = store.progressRecords(props.profile.id, periodStart("3m", now));
  const points = weeklyTotalVolume(records, now, CHART_WEEKS).map((point) => ({ date: point.date, value: seals(point.value, sealKg) ?? 0 }));
  if (points.filter((point) => point.value > 0).length < MIN_WEEKS_WITH_DATA) return null;
  const last = points.at(-1);
  return (
    <section class="home-chart" data-testid="weekly-seals">
      <div class="row-between">
        <span class="section-label">LEVANTADO / SEMANA</span>
        <span class="mono small strong" data-testid="weekly-seals-value">
          {last ? `${formatNumber(last.value, 2)} focas` : ""}
        </span>
      </div>
      <WeeklyBarChart points={points} label="Peso total levantado por semana, en focas" unit="focas" />
    </section>
  );
}
