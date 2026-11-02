import { useEffect, useState } from "preact/hooks";

/**
 * Temporizador de descanso entre series. Se arranca desde un entrenamiento y sigue visible en toda la app hasta
 * pararlo. Al acabar, los bordes de la pantalla parpadean durante ALARM_MS o hasta tocar la pantalla.
 * Se guarda la hora de fin (no lo que queda), así cuenta bien aunque iOS congele la app en segundo plano, y la
 * duración, para la barra que se va agotando.
 */
export const REST_TIMER_OPTIONS = [
  { seconds: 90, label: "1,5 min" },
  { seconds: 180, label: "3 min" },
] as const;

export const ALARM_MS = 10_000;
const STORAGE_KEY = "salud.restTimer";

interface TimerRun {
  endAt: number;
  totalMs: number;
}

let run: TimerRun | null = load();
const listeners = new Set<() => void>();

function load(): TimerRun | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<TimerRun> | null;
    const { endAt, totalMs } = value ?? {};
    return typeof endAt === "number" && typeof totalMs === "number" && totalMs > 0 ? { endAt, totalMs } : null;
  } catch {
    return null;
  }
}

function setRun(value: TimerRun | null): void {
  run = value;
  try {
    if (value === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sin almacenamiento el temporizador sigue funcionando mientras la app esté abierta.
  }
  listeners.forEach((listener) => listener());
}

export function startRestTimer(seconds: number): void {
  setRun({ endAt: Date.now() + seconds * 1000, totalMs: seconds * 1000 });
}

/** Para la cuenta atrás o apaga el parpadeo: vuelve a los botones. */
export function stopRestTimer(): void {
  setRun(null);
}

export type RestTimerState = { phase: "idle" } | { phase: "running"; remainingMs: number; totalMs: number } | { phase: "alarm" };

function stateAt(now: number): RestTimerState {
  if (run === null) return { phase: "idle" };
  if (now < run.endAt) return { phase: "running", remainingMs: run.endAt - now, totalMs: run.totalMs };
  if (now < run.endAt + ALARM_MS) return { phase: "alarm" };
  return { phase: "idle" };
}

export function useRestTimer(): RestTimerState {
  const [, setTick] = useState(0);
  const state = stateAt(Date.now());
  useEffect(() => {
    const listener = () => setTick((tick) => tick + 1);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
  useEffect(() => {
    if (state.phase === "idle") {
      // El parpadeo ya ha durado lo suyo (o pasó con la app cerrada): se olvida la hora de fin.
      if (run !== null) setRun(null);
      return;
    }
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 250);
    return () => window.clearInterval(timer);
  }, [state.phase]);
  return state;
}

/** «1:29»: minutos y segundos que faltan, redondeando hacia arriba. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Botones de 1,5 y 3 min, dentro del entrenamiento. Mientras corre o parpadea, su sitio lo ocupa la cuenta atrás. */
export function RestTimerButtons() {
  const state = useRestTimer();
  if (state.phase !== "idle") return <div class="rest-timer-slot" aria-hidden="true" />;
  return (
    <div class="rest-timer-buttons" data-testid="rest-timer-buttons">
      {REST_TIMER_OPTIONS.map((option) => (
        <button
          key={option.seconds}
          class="chip rest-timer-start"
          onClick={() => startRestTimer(option.seconds)}
          aria-label={`Descanso de ${option.label}`}
          data-testid={`rest-timer-${option.seconds}`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Cuenta atrás fija arriba en toda la app: una barra del color de los detalles que se vacía de izquierda a derecha.
 * Tocar cualquier punto de la barra la para. Al acabar, parpadean los bordes de la pantalla.
 */
export function RestTimerOverlay() {
  const state = useRestTimer();
  const running = state.phase === "running";
  // Mientras corre, la franja superior crece para que la cuenta atrás no tape el contenido.
  useEffect(() => {
    document.documentElement.classList.toggle("timer-on", running);
    return () => document.documentElement.classList.remove("timer-on");
  }, [running]);
  if (state.phase === "running") {
    const time = formatRemaining(state.remainingMs);
    const emptied = 100 - Math.min(100, (state.remainingMs / state.totalMs) * 100);
    // Dos capas con el mismo texto: la de abajo sin color y la de color recortada a lo que queda, para que el
    // texto se lea igual sobre la parte llena y sobre la vacía.
    return (
      <button class="rest-timer" onClick={stopRestTimer} aria-label={`Descanso: quedan ${time}. Pulsa para parar.`} data-testid="rest-timer">
        <span class="rest-timer-layer" aria-hidden="true">
          <span class="rest-timer-stop-icon" />
          <span data-testid="rest-timer-time">{time}</span>
        </span>
        <span
          class="rest-timer-layer rest-timer-fill"
          style={{ clipPath: `inset(0 0 0 ${emptied}%)` }}
          aria-hidden="true"
          data-testid="rest-timer-fill"
        >
          <span class="rest-timer-stop-icon" />
          <span>{time}</span>
        </span>
      </button>
    );
  }
  if (state.phase === "alarm") {
    return (
      <div
        class="rest-timer-alarm"
        role="alert"
        aria-label="Descanso terminado. Toca la pantalla para cerrar."
        onClick={stopRestTimer}
        data-own-swipe
        data-testid="rest-timer-alarm"
      >
        {/* Cuatro anillos que se encienden de fuera hacia dentro, como la onda de una gota en el agua. */}
        {[0, 1, 2, 3].map((ring) => (
          <span key={ring} class={`rest-timer-ring rest-timer-ring-${ring}`} aria-hidden="true" />
        ))}
      </div>
    );
  }
  return null;
}
