import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { formatTinyDay, isoWeek } from "../domain/dates";
import { formatNumber } from "../domain/numbers";
import type { ChartPoint } from "../domain/progress";

const WIDTH = 320;
const PADDING = { top: 12, right: 10, bottom: 22, left: 42 };

function yRange(values: number[], includeZero: boolean): [number, number] {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (includeZero) min = Math.min(0, min);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.1;
  return [includeZero ? min : min - pad, max + pad];
}

function describe(points: ChartPoint[], label: string, digits: number): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return `${label}: sin datos`;
  return `${label}: ${points.length} puntos, de ${formatNumber(first.value, digits)} el ${formatTinyDay(first.date)} a ${formatNumber(last.value, digits)} el ${formatTinyDay(last.date)}`;
}

function Axis(props: { min: number; max: number; height: number; first: Date; last: Date; digits: number }) {
  const bottom = props.height - PADDING.bottom;
  return (
    <g class="chart-axis">
      <line x1={PADDING.left} y1={bottom} x2={WIDTH - PADDING.right} y2={bottom} />
      <text x={PADDING.left - 6} y={PADDING.top + 4} text-anchor="end">
        {formatNumber(props.max, props.digits)}
      </text>
      <text x={PADDING.left - 6} y={bottom} text-anchor="end">
        {formatNumber(props.min, props.digits)}
      </text>
      <text x={PADDING.left} y={props.height - 4} text-anchor="start">
        {formatTinyDay(props.first)}
      </text>
      <text x={WIDTH - PADDING.right} y={props.height - 4} text-anchor="end">
        {formatTinyDay(props.last)}
      </text>
    </g>
  );
}

/** Línea temporal: el eje X es proporcional a las fechas. */
export function LineChart(props: { points: ChartPoint[]; label: string; accent?: boolean; height?: number; digits?: number }) {
  const height = props.height ?? 170;
  const digits = props.digits ?? 1;
  const points = props.points;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const [min, max] = yRange(points.map((point) => point.value), false);
  const start = first.date.getTime();
  const span = Math.max(last.date.getTime() - start, 1);
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = height - PADDING.top - PADDING.bottom;
  const x = (date: Date) => PADDING.left + (points.length === 1 ? plotWidth / 2 : ((date.getTime() - start) / span) * plotWidth);
  const y = (value: number) => PADDING.top + (1 - (value - min) / (max - min)) * plotHeight;
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(point.date).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  return (
    <svg class={`chart${props.accent ? " chart-accent" : ""}`} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={describe(points, props.label, digits)}>
      <Axis min={min} max={max} height={height} first={first.date} last={last.date} digits={digits} />
      <path class="chart-line" d={path} />
      {points.map((point) => (
        <circle class="chart-dot" cx={x(point.date)} cy={y(point.value)} r={3} />
      ))}
    </svg>
  );
}

/** Barras con valores visibles y espacio suficiente para leerlos sin solaparse. */
export function BarChart(props: { points: ChartPoint[]; label: string; accent?: boolean; height?: number; digits?: number; unit?: string; weekly?: boolean }) {
  const points = props.points;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const digits = props.digits ?? 2;
  const unit = props.unit ?? "focas";
  const height = props.height ?? 180;
  const longest = Math.max(...points.map(point => formatNumber(point.value, digits).length));
  const slotWidth = Math.max(40, longest * 7 + 12);
  const [, max] = yRange(points.map(point => point.value), true);
  const left = Math.max(PADDING.left, formatNumber(max, digits).length * 6 + 10);
  const width = Math.max(WIDTH, left + PADDING.right + points.length * slotWidth);
  const top = 32;
  const bottom = height - PADDING.bottom;
  const plotHeight = bottom - top;
  const plotWidth = width - left - PADDING.right;
  const slot = plotWidth / points.length;
  const barWidth = Math.min(28, slot * 0.65);
  const x = (index: number) => left + index * slot + slot / 2;
  const y = (value: number) => top + (1 - value / max) * plotHeight;
  return (
    <ChartViewport width={width} latest={last.date.getTime()} label={props.label}>
      <svg class={`chart${props.weekly ? " weekly-bars" : ""}${props.accent ? " chart-accent" : ""}`} style={{ minWidth: width }} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={describe(points, `${props.label}, en ${unit}`, digits)}>
        <g class="chart-axis">
          <text x={left - 6} y={14} text-anchor="end">{unit.toUpperCase()}</text>
          {[0, max / 2, max].map(tick => <text key={tick} x={left - 6} y={y(tick) + 3} text-anchor="end">{formatNumber(tick, digits)}</text>)}
          <line x1={left} y1={bottom} x2={width - PADDING.right} y2={bottom} />
          {points.map((point, index) => <text key={index} x={x(index)} y={height - 6} text-anchor="middle">{props.weekly ? isoWeek(point.date) : formatTinyDay(point.date)}</text>)}
        </g>
        {points.map((point, index) => <g key={index}>
          <title>{formatTinyDay(point.date)}: {formatNumber(point.value, digits)} {unit}</title>
          {point.value > 0 ? <rect class={props.weekly ? "weekly-bar" : "chart-bar"} x={x(index) - barWidth / 2} y={y(point.value)} width={barWidth} height={Math.max(bottom - y(point.value), 1)} rx={3} /> : null}
          <text class="chart-bar-value" x={x(index)} y={y(point.value) - 7} text-anchor="middle" data-testid="bar-volume-value" data-value={point.value}>{formatNumber(point.value, digits)}</text>
        </g>)}
      </svg>
    </ChartViewport>
  );
}

/** El historial largo se desplaza hasta los datos más recientes y conserva cada cifra legible. */
function ChartViewport(props: { width: number; latest: number; label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element) element.scrollLeft = element.scrollWidth - element.clientWidth;
  }, [props.width, props.latest]);
  return <div class="bar-chart-scroll" ref={ref} role="group" aria-label={`${props.label}: desliza para ver el historial`} tabIndex={0} data-own-swipe>{props.children}</div>;
}

/** Barras de inicio, con la misma unidad y cifras que Evolución. */
export function WeeklyBarChart(props: { points: ChartPoint[]; label: string; unit: string; height?: number; digits?: number }) {
  return <BarChart {...props} weekly accent />;
}

/**
 * Peso corporal (eje Y izquierdo) y % de grasa (eje Y derecho) en la misma gráfica, una medición por semana;
 * el eje X lleva el número de semana del año.
 */
export function BodyChart(props: { points: { date: Date; weight: number; fat: number | null }[]; unit: string; height?: number }) {
  const height = props.height ?? 190;
  const points = props.points;
  if (points.length === 0) return null;
  const pad = { top: 26, right: 40, bottom: 22, left: 40 };
  const plotWidth = WIDTH - pad.left - pad.right;
  const bottom = height - pad.bottom;
  const plotHeight = bottom - pad.top;
  const x = (index: number) => pad.left + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
  const [wMin, wMax] = yRange(points.map((point) => point.weight), false);
  const fats = points.flatMap((point, index) => (point.fat === null ? [] : [{ index, value: point.fat }]));
  const [fMin, fMax] = fats.length > 0 ? yRange(fats.map((point) => point.value), false) : [0, 1];
  const yWeight = (value: number) => pad.top + (1 - (value - wMin) / (wMax - wMin)) * plotHeight;
  const yFat = (value: number) => pad.top + (1 - (value - fMin) / (fMax - fMin)) * plotHeight;
  const line = (coords: [number, number][]) => coords.map(([cx, cy], index) => `${index === 0 ? "M" : "L"}${cx.toFixed(1)},${cy.toFixed(1)}`).join(" ");
  // Con muchas semanas, solo se rotulan algunas para que no se pisen.
  const labelEvery = Math.ceil(points.length / 8);
  const last = points[points.length - 1]!;
  return (
    <svg
      class="chart body-chart"
      viewBox={`0 0 ${WIDTH} ${height}`}
      role="img"
      aria-label={`Peso y grasa corporal: ${points.length} mediciones; la última, ${formatNumber(last.weight, 1)} ${props.unit}${last.fat === null ? "" : ` y ${formatNumber(last.fat, 1)} %`}`}
    >
      <g class="chart-axis">
        <text class="body-legend-weight" x={pad.left} y={10} text-anchor="start">
          — PESO ({props.unit.toUpperCase()})
        </text>
        <text class="body-legend-fat" x={WIDTH - pad.right} y={10} text-anchor="end">
          % GRASA —
        </text>
        <line x1={pad.left} y1={bottom} x2={WIDTH - pad.right} y2={bottom} />
        <text x={pad.left - 6} y={pad.top + 4} text-anchor="end">
          {formatNumber(wMax, 1)}
        </text>
        <text x={pad.left - 6} y={bottom} text-anchor="end">
          {formatNumber(wMin, 1)}
        </text>
        {fats.length > 0 ? (
          <>
            <text x={WIDTH - pad.right + 6} y={pad.top + 4} text-anchor="start">
              {formatNumber(fMax, 1)}
            </text>
            <text x={WIDTH - pad.right + 6} y={bottom} text-anchor="start">
              {formatNumber(fMin, 1)}
            </text>
          </>
        ) : null}
        {points.map((point, index) =>
          index % labelEvery === 0 || index === points.length - 1 ? (
            <text key={point.date.getTime()} x={x(index)} y={height - 6} text-anchor="middle">
              {isoWeek(point.date)}
            </text>
          ) : null,
        )}
      </g>
      <path class="body-line-weight" d={line(points.map((point, index) => [x(index), yWeight(point.weight)]))} />
      {points.map((point, index) => (
        <circle key={point.date.getTime()} class="body-dot-weight" cx={x(index)} cy={yWeight(point.weight)} r={3} />
      ))}
      {fats.length > 0 ? <path class="body-line-fat" d={line(fats.map((point) => [x(point.index), yFat(point.value)]))} /> : null}
      {fats.map((point) => (
        <circle key={point.index} class="body-dot-fat" cx={x(point.index)} cy={yFat(point.value)} r={3} />
      ))}
    </svg>
  );
}
