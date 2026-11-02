import { useEffect, useState } from "preact/hooks";
import { MUSCLE_GROUP_LABELS } from "../domain/catalog";
import { dateFromDayKey, dayKey, formatShortDay, formatTime, weekLabel } from "../domain/dates";
import { editableNumber, formatNumber, formatWeight, fromKilograms, parseDecimal, round, toKilograms } from "../domain/numbers";
import {
  bestWeightForMovement,
  movements,
  PERIODS,
  periodStart,
  seals,
  sessionVolumes,
  strengthSeries,
  trainedGroups,
  weeklyVolume,
  type ChartPoint,
  type ProgressPeriod,
} from "../domain/progress";
import type { BodyMetric, MuscleGroup, Profile, WeightUnit } from "../domain/types";
import { isWeighInTime } from "../domain/weighing";
import type { SaludStore } from "../data/store";
import { BarChart, BodyChart, LineChart } from "../ui/charts";
import { useStore } from "../ui/context";
import { Card, ChipPicker, Empty, SectionLabel, Screen, Stat } from "../ui/components";

export function Progress(props: { profile: Profile }) {
  const store = useStore();
  const unit = store.settings.weightUnit;
  const sealKg = store.settings.sealEquivalentKg;
  const [period, setPeriod] = useState<ProgressPeriod>("3m");
  const [movementKey, setMovementKey] = useState<string | null>(null);
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [editing, setEditing] = useState<BodyMetric | null>(null);

  // Volumen de datos pequeño: se recalcula en cada render, que ocurre al cambiar datos o periodo.
  const records = store.progressRecords(props.profile.id, periodStart(period, new Date()));
  const movementOptions = movements(records);
  const selectedMovement = movementOptions.find((m) => m.key === movementKey)?.key ?? movementOptions[0]?.key ?? null;
  const groups = trainedGroups(records);
  const selectedGroup = group && groups.includes(group) ? group : (groups[0] ?? null);
  const strength = selectedMovement ? strengthSeries(records, selectedMovement) : [];
  const best = selectedMovement ? bestWeightForMovement(records, selectedMovement) : null;
  const bestE1rm = strength.reduce<number | null>((max, point) => (max === null || point.value > max ? point.value : max), null);
  const toSeals = (points: ChartPoint[]) => points.map((point) => ({ date: point.date, value: seals(point.value, sealKg) ?? 0 }));

  const metrics = store.metrics(props.profile.id);
  const weeklyMetrics = store.weeklyMetrics(props.profile.id);

  return (
    <Screen title="EVOLUCIÓN" route={{ name: "progress" }}>
      {weeklyMetrics.length > 0 ? (
        <>
        <SectionLabel text="Medias semanales" />
        <Card>
          <BodyChart
            points={weeklyMetrics.map((metric) => ({
              date: dateFromDayKey(metric.week),
              weight: fromKilograms(metric.weightKg, unit),
              fat: metric.bodyFatPercent,
            }))}
            unit={unit}
          />
          <ul class="list">
            {[...weeklyMetrics].reverse().map((metric) => (
              <li key={metric.week} class="list-row" data-testid={`weekly-metric-${metric.week}`}>
                <span class="mono">{weekLabel(dateFromDayKey(metric.week))}</span>
                <span class="mono strong" data-testid="weekly-average">{formatWeight(metric.weightKg, unit, 2)}</span>
                <span class="small muted">{metric.count} {metric.count === 1 ? "pesaje" : "pesajes"}</span>
              </li>
            ))}
          </ul>
          <p class="footnote">Media de todos los pesajes de lunes a domingo. No se cuentan los días sin registro.</p>
        </Card>
        </>
      ) : null}
      <TodayEntry store={store} profile={props.profile} unit={unit} />
      <p class="footnote">Días de pesaje: lunes, miércoles, viernes y sábado.</p>

      <ChipPicker label="Periodo" options={PERIODS} value={period} onChange={setPeriod} testId="period" />

      <SectionLabel text="Fuerza · e1RM estimado" />
      <Card>
        {movementOptions.length === 0 ? (
          <Empty title="Sin series anotadas" message="Termina entrenamientos para ver tu evolución." />
        ) : (
          <>
            <label class="field">
              <span class="field-label">EJERCICIO</span>
              <select value={selectedMovement ?? ""} onChange={(event) => setMovementKey(event.currentTarget.value)} data-testid="movement-select">
                {movementOptions.map((movement) => (
                  <option value={movement.key} key={movement.key}>
                    {movement.name}
                  </option>
                ))}
              </select>
            </label>
            <div class="stats">
              <Stat
                caption="Mejor peso"
                value={best === null ? "—" : formatNumber(seals(best, sealKg) ?? 0, 2)}
                unit="focas"
              />
              <Stat
                caption="Mejor e1RM"
                value={bestE1rm === null ? "—" : formatNumber(seals(bestE1rm, sealKg) ?? 0, 2)}
                unit="focas"
                footnote="Estimación"
              />
            </div>
            <LineChart points={toSeals(strength)} label="Evolución del 1RM estimado, en focas" digits={2} accent />
          </>
        )}
      </Card>
      <p class="footnote">e1RM (Epley) = peso × (1 + reps/30). Estimación sin rest-pause ni alternativas.</p>

      <SectionLabel text="Volumen por sesión · focas" />
      <Card>
        {records.length === 0 ? <p class="muted">Sin sesiones en este periodo.</p> : <BarChart points={toSeals(sessionVolumes(records))} label="Volumen por sesión" unit="focas" />}
      </Card>
      <p class="footnote">Volumen en focas = peso × repeticiones ÷ {formatNumber(sealKg)} kg por foca.</p>

      <SectionLabel text="Grupo muscular · volumen semanal en focas" />
      <Card>
        {selectedGroup === null ? (
          <p class="muted">Sin datos por grupo muscular.</p>
        ) : (
          <>
            <label class="field">
              <span class="field-label">GRUPO</span>
              <select value={selectedGroup} onChange={(event) => setGroup(event.currentTarget.value as MuscleGroup)}>
                {groups.map((item) => (
                  <option value={item} key={item}>
                    {MUSCLE_GROUP_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
            <BarChart points={toSeals(weeklyVolume(records, selectedGroup))} label="Volumen semanal del grupo muscular" unit="focas" accent />
          </>
        )}
      </Card>

      <SectionLabel text="Todos los pesajes" />
      <Card>
        {metrics.length === 0 ? (
          <p class="muted" data-testid="metrics-empty">
            Sin mediciones todavía.
          </p>
        ) : (
          <>
            <ul class="list">
              {[...metrics].reverse().map((metric) => (
                <li key={metric.id} class="list-row">
                  <button class="list-main list-button" onClick={() => setEditing(metric)} data-testid={`metric-${metric.day}`}>
                    <span class="metric-date mono">
                      <span>{formatShortDay(dateFromDayKey(metric.day))}</span>
                      <span class="small muted">{formatTime(new Date(metric.measuredAt))}</span>
                    </span>
                    <span class="mono strong">{formatWeight(metric.weightKg, unit, 1)}</span>
                    {metric.bodyFatPercent !== null ? <span class="mono muted">{formatNumber(metric.bodyFatPercent, 1)} %</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {editing ? <MetricEditor store={store} metric={editing} unit={unit} onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

/** Tiempo que el botón muestra «Guardado ✓» o el error antes de volver a su texto. */
const SAVE_FEEDBACK_MS = 4_000;

function TodayEntry(props: { store: SaludStore; profile: Profile; unit: WeightUnit }) {
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);
  const canWeigh = isWeighInTime(now);
  const existing = props.store.metric(props.profile.id, today);
  // Cada guardado añade un pesaje; el último de hoy se ve junto al título.
  const [weight, setWeight] = useState("");
  const [fat, setFat] = useState("");
  const [saving, setSaving] = useState(false);
  // Sin texto debajo: el propio botón dice si se ha guardado o qué falla.
  const [feedback, setFeedback] = useState<{ kind: "saved" } | { kind: "error"; text: string } | null>(null);

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), SAVE_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  const save = async () => {
    if (saving) return;
    const parsedWeight = parseDecimal(weight);
    if (parsedWeight === null) {
      setFeedback({ kind: "error", text: "Introduce un peso corporal válido." });
      return;
    }
    const parsedFat = fat.trim() === "" ? null : parseDecimal(fat);
    if (fat.trim() !== "" && parsedFat === null) {
      setFeedback({ kind: "error", text: "Introduce un porcentaje de grasa válido." });
      return;
    }
    try {
      setSaving(true);
      await props.store.saveMetric(props.profile.id, today, toKilograms(parsedWeight, props.unit), parsedFat);
      setFeedback({ kind: "saved" });
      setWeight("");
      setFat("");
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div class="row-between">
        <SectionLabel text={`Hoy · ${props.profile.name}`} dot />
        {existing ? (
          <span class="week-metric mono strong" data-testid="today-metric">
            {formatNumber(round(fromKilograms(existing.weightKg, props.unit), 1), 1)} {props.unit}
            {existing.bodyFatPercent !== null ? <span class="week-metric-fat">{formatNumber(existing.bodyFatPercent, 1)} %</span> : null}
          </span>
        ) : null}
      </div>
      <Card>
        <div class="two-columns">
          <label class="field">
            <span class="field-label">PESO ({props.unit.toUpperCase()})</span>
            <input
              class="big-input"
              inputMode="decimal"
              autoComplete="off"
              value={weight}
              disabled={!canWeigh || saving}
              onInput={(event) => setWeight(event.currentTarget.value)}
              data-testid="today-weight"
            />
          </label>
          <label class="field">
            <span class="field-label">GRASA (%)</span>
            <input
              class="big-input"
              inputMode="decimal"
              autoComplete="off"
              value={fat}
              disabled={!canWeigh || saving}
              onInput={(event) => setFat(event.currentTarget.value)}
              data-testid="today-fat"
            />
          </label>
        </div>
        <button
          class={`primary-button${feedback?.kind === "saved" ? " button-saved" : feedback?.kind === "error" ? " button-error" : ""}`}
          onClick={save}
          disabled={saving || !canWeigh}
          aria-live="polite"
          data-testid="save-today"
        >
          {!canWeigh ? "Disponible de 07:00 a 12:00" : saving ? "Guardando…" : feedback?.kind === "saved" ? "Guardado ✓" : feedback?.kind === "error" ? feedback.text : "Guardar pesaje"}
        </button>
        <p class="footnote">Nuevos pesajes: de 07:00 a 12:00 del mediodía, hora del iPhone.</p>
      </Card>
    </>
  );
}

function MetricEditor(props: { store: SaludStore; metric: BodyMetric; unit: WeightUnit; onClose: () => void }) {
  const [weight, setWeight] = useState(editableNumber(fromKilograms(props.metric.weightKg, props.unit), 2));
  const [fat, setFat] = useState(props.metric.bodyFatPercent === null ? "" : editableNumber(props.metric.bodyFatPercent, 2));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const parsedWeight = parseDecimal(weight);
    const parsedFat = fat.trim() === "" ? null : parseDecimal(fat);
    if (parsedWeight === null || (fat.trim() !== "" && parsedFat === null)) {
      setError("Número no válido.");
      return;
    }
    try {
      setSaving(true);
      await props.store.saveMetric(props.metric.profileId, props.metric.day, toKilograms(parsedWeight, props.unit), parsedFat, props.metric.id);
      props.onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Editar medición">
      <div class="sheet">
        <SectionLabel text={`${formatShortDay(dateFromDayKey(props.metric.day))} · ${formatTime(new Date(props.metric.measuredAt))}`} dot />
        <div class="two-columns">
          <label class="field">
            <span class="field-label">PESO ({props.unit.toUpperCase()})</span>
            <input class="big-input" inputMode="decimal" value={weight} onInput={(event) => setWeight(event.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="field-label">GRASA (%)</span>
            <input class="big-input" inputMode="decimal" value={fat} onInput={(event) => setFat(event.currentTarget.value)} />
          </label>
        </div>
        {error ? <p class="error-text">{error}</p> : null}
        <button class="primary-button" onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar"}
        </button>
        {/* Las mediciones se corrigen, pero no se borran. */}
        <button class="secondary-button" onClick={props.onClose}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
