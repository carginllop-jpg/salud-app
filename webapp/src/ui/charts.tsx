import { formatTinyDay } from "../domain/dates";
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

/** Barras equiespaciadas, una por punto. */
export function BarChart(props: { points: ChartPoint[]; label: string; accent?: boolean; height?: number }) {
  const height = props.height ?? 160;
  const points = props.points;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const [, max] = yRange(points.map((point) => point.value), true);
  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = height - PADDING.top - PADDING.bottom;
  const slot = plotWidth / points.length;
  const barWidth = Math.max(2, Math.min(28, slot * 0.7));
  return (
    <svg class={`chart${props.accent ? " chart-accent" : ""}`} viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={describe(points, props.label, 0)}>
      <Axis min={0} max={max} height={height} first={first.date} last={last.date} digits={0} />
      {points.map((point, index) => {
        const barHeight = (point.value / max) * plotHeight;
        return (
          <rect
            class="chart-bar"
            x={PADDING.left + index * slot + (slot - barWidth) / 2}
            y={PADDING.top + plotHeight - barHeight}
            width={barWidth}
            height={Math.max(barHeight, 1)}
            rx={2}
          />
        );
      })}
    </svg>
  );
}

/**
 * Evolución semanal con el emoji del perfil (🐀 o 🦭) sobre el último valor y una línea con los
 * anteriores. Puntos equiespaciados: una semana por punto.
 */
export function TrendChart(props: { points: ChartPoint[]; label: string; emoji: string; height?: number; digits?: number }) {
  const height = props.height ?? 130;
  const digits = props.digits ?? 1;
  const points = props.points;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return null;
  const [, max] = yRange(points.map((point) => point.value), true);
  const top = PADDING.top + 14;
  const plotWidth = WIDTH - PADDING.left - PADDING.right - 12;
  const plotHeight = height - top - PADDING.bottom;
  const x = (index: number) => PADDING.left + (points.length === 1 ? plotWidth : (index / (points.length - 1)) * plotWidth);
  const y = (value: number) => top + (1 - value / max) * plotHeight;
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ");
  const lastX = x(points.length - 1);
  const lastY = y(last.value);
  return (
    <svg class="chart chart-accent trend-chart" viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={describe(points, props.label, digits)}>
      <Axis min={0} max={max} height={height} first={first.date} last={last.date} digits={digits} />
      <path class="chart-line" d={path} />
      {points.slice(0, -1).map((point, index) => (
        <circle class="chart-dot" cx={x(index)} cy={y(point.value)} r={2.5} />
      ))}
      <text class="trend-emoji" x={lastX} y={lastY} text-anchor="middle" dominant-baseline="central">
        {props.emoji}
      </text>
    </svg>
  );
}
