import { useState } from "preact/hooks";
import { MUSCLE_GROUP_LABELS } from "../domain/catalog";
import { dateFromDayKey, dayKey, formatShortDay } from "../domain/dates";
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
import type { SaludStore } from "../data/store";
import { BarChart, LineChart } from "../ui/charts";
import { useStore } from "../ui/context";
import { Card, ChipPicker, Empty, SectionLabel, Screen, Stat } from "../ui/components";

function sealText(kilograms: number, equivalent: number): string | null {
  const value = seals(kilograms, equivalent);
  return value === null ? null : `≈ ${formatNumber(value, 2, 2)} focas`;
}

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
  const toUnit = (points: ChartPoint[]) => points.map((point) => ({ date: point.date, value: round(fromKilograms(point.value, unit), 2) }));

  const metrics = store.metrics(props.profile.id);
  const latest = metrics.at(-1);

  return (
    <Screen title="MEJORA" route={{ name: "progress" }}>
      <TodayEntry store={store} profile={props.profile} unit={unit} sealKg={sealKg} latest={latest} />

      <ChipPicker label="Periodo" options={PERIODS} value={period} onChange={setPeriod} testId="period" />

      <SectionLabel text="Fuerza · e1RM estimado" />
      <Card>
        {movementOptions.length === 0 ? (
          <Empty title="Sin series completadas" message="Completa entrenamientos para ver tu evolución en este periodo." />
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
                value={best === null ? "—" : formatNumber(round(fromKilograms(best, unit), 1), 1)}
                unit={unit}
                footnote={best === null ? null : sealText(best, sealKg)}
              />
              <Stat
                caption="Mejor e1RM"
                value={bestE1rm === null ? "—" : formatNumber(round(fromKilograms(bestE1rm, unit), 1), 1)}
                unit={unit}
                footnote="Estimación"
              />
            </div>
            <LineChart points={toUnit(strength)} label="Evolución del 1RM estimado" accent />
          </>
        )}
      </Card>
      <p class="footnote">e1RM (Epley) = peso × (1 + reps / 30). Es una estimación; excluye series rest-pause y alternativas por dolor.</p>

      <SectionLabel text="Volumen por sesión" />
      <Card>
        {records.length === 0 ? <p class="muted">Sin sesiones en este periodo.</p> : <BarChart points={toUnit(sessionVolumes(records))} label="Volumen por sesión" />}
      </Card>
      <p class="footnote">Volumen = Σ(peso × repeticiones) de las series completadas, en {unit} × reps.</p>

      <SectionLabel text="Grupo muscular · volumen semanal" />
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
            <BarChart points={toUnit(weeklyVolume(records, selectedGroup))} label="Volumen semanal del grupo muscular" accent />
          </>
        )}
      </Card>
      <p class="footnote">Por grupo muscular solo se compara volumen: los pesos de ejercicios distintos no se suman como fuerza.</p>

      <SectionLabel text="Peso y grasa corporal" />
      <Card>
        {metrics.length === 0 ? (
          <p class="muted" data-testid="metrics-empty">
            Sin mediciones todavía.
          </p>
        ) : (
          <>
            <LineChart
              points={metrics.map((metric) => ({ date: dateFromDayKey(metric.day), value: round(fromKilograms(metric.weightKg, unit), 1) }))}
              label="Historial de peso corporal"
            />
            {metrics.some((metric) => metric.bodyFatPercent !== null) ? (
              <LineChart
                points={metrics.flatMap((metric) =>
                  metric.bodyFatPercent === null ? [] : [{ date: dateFromDayKey(metric.day), value: metric.bodyFatPercent }],
                )}
                label="Historial de grasa corporal"
                accent
                height={140}
              />
            ) : null}
            <ul class="list">
              {[...metrics].reverse().map((metric) => (
                <li key={metric.id} class="list-row">
                  <button class="list-main list-button" onClick={() => setEditing(metric)} data-testid={`metric-${metric.day}`}>
                    <span class="mono">{formatShortDay(dateFromDayKey(metric.day))}</span>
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

function TodayEntry(props: { store: SaludStore; profile: Profile; unit: WeightUnit; sealKg: number; latest: BodyMetric | undefined }) {
  const today = dayKey(new Date());
  const existing = props.store.metric(props.profile.id, today);
  const [weight, setWeight] = useState(existing ? editableNumber(fromKilograms(existing.weightKg, props.unit), 2) : "");
  const [fat, setFat] = useState(existing?.bodyFatPercent != null ? editableNumber(existing.bodyFatPercent, 2) : "");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const save = () => {
    const parsedWeight = parseDecimal(weight);
    if (parsedWeight === null) {
      setMessage({ text: "Introduce un peso corporal válido.", error: true });
      return;
    }
    const parsedFat = fat.trim() === "" ? null : parseDecimal(fat);
    if (fat.trim() !== "" && parsedFat === null) {
      setMessage({ text: "Introduce un porcentaje de grasa válido.", error: true });
      return;
    }
    try {
      void props.store.saveMetric(props.profile.id, today, toKilograms(parsedWeight, props.unit), parsedFat);
      setMessage({ text: "Guardado.", error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };

  return (
    <>
      <SectionLabel text="Hoy" dot />
      <Card>
        <div class="two-columns">
          <label class="field">
            <span class="field-label">PESO ({props.unit.toUpperCase()})</span>
            <input
              class="big-input"
              inputMode="decimal"
              autoComplete="off"
              value={weight}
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
              onInput={(event) => setFat(event.currentTarget.value)}
              data-testid="today-fat"
            />
          </label>
        </div>
        <button class="primary-button" onClick={save} data-testid="save-today">
          Guardar medición de hoy
        </button>
        {message ? <p class={message.error ? "error-text" : "ok-text"}>{message.text}</p> : null}
        {props.latest ? (
          <Stat
            caption={`Último peso · ${formatShortDay(dateFromDayKey(props.latest.day))}`}
            value={formatNumber(round(fromKilograms(props.latest.weightKg, props.unit), 1), 1)}
            unit={props.unit}
            footnote={`${sealText(props.latest.weightKg, props.sealKg) ?? ""} · equivalencia recreativa: 1 foca = ${formatNumber(props.sealKg)} kg (cámbiala en Ajustes)`}
            testId="latest-weight"
          />
        ) : null}
        <p class="footnote">Peso entre 20 y 400 kg. Grasa opcional entre 1 y 75 %.</p>
      </Card>
    </>
  );
}

function MetricEditor(props: { store: SaludStore; metric: BodyMetric; unit: WeightUnit; onClose: () => void }) {
  const [weight, setWeight] = useState(editableNumber(fromKilograms(props.metric.weightKg, props.unit), 2));
  const [fat, setFat] = useState(props.metric.bodyFatPercent === null ? "" : editableNumber(props.metric.bodyFatPercent, 2));
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const parsedWeight = parseDecimal(weight);
    const parsedFat = fat.trim() === "" ? null : parseDecimal(fat);
    if (parsedWeight === null || (fat.trim() !== "" && parsedFat === null)) {
      setError("Número no válido.");
      return;
    }
    try {
      void props.store.saveMetric(props.metric.profileId, props.metric.day, toKilograms(parsedWeight, props.unit), parsedFat);
      props.onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const remove = () => {
    if (window.confirm("¿Borrar esta medición?")) {
      void props.store.deleteMetric(props.metric.profileId, props.metric.day);
      props.onClose();
    }
  };

  return (
    <div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Editar medición">
      <div class="sheet">
        <SectionLabel text={formatShortDay(dateFromDayKey(props.metric.day))} dot />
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
        <button class="primary-button" onClick={save}>
          Guardar
        </button>
        <div class="button-row">
          <button class="secondary-button" onClick={props.onClose}>
            Cancelar
          </button>
          <button class="secondary-button danger" onClick={remove}>
            Borrar
          </button>
        </div>
      </div>
    </div>
  );
}
