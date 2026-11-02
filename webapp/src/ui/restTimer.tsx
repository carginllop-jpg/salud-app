import { useEffect, useState } from "preact/hooks";

/**
 * Temporizador de descanso entre series. Se arranca desde un entrenamiento y sigue visible en toda la app hasta
 * pararlo. Al acabar, los bordes de la pantalla parpadean durante ALARM_MS o hasta tocar la pantalla.
 * Se guarda la hora de fin (no lo que queda), así cuenta bien aunque iOS congele la app en segundo plano.
 */
export const REST_TIMER_OPTIONS = [
  { seconds: 90, label: "1,5 min" },
  { seconds: 180, label: "3 min" },
] as const;

export const ALARM_MS = 10_000;
const STORAGE_KEY = "salud.restTimerEnd";

let endAt: number | null = load();
const listeners = new Set<() => void>();

function load(): number | null {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY));
    return value > 0 && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function setEnd(value: number | null): void {
  endAt = value;
  try {
    if (value === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    // Sin almacenamiento el temporizador sigue funcionando mientras la app esté abierta.
  }
  listeners.forEach((listener) => listener());
}

export function startRestTimer(seconds: number): void {
  setEnd(Date.now() + seconds * 1000);
}

/** Para la cuenta atrás o apaga el parpadeo: vuelve a los botones. */
export function stopRestTimer(): void {
  setEnd(null);
}

export type RestTimerState = { phase: "idle" } | { phase: "running"; remainingMs: number } | { phase: "alarm" };

function stateAt(now: number): RestTimerState {
  if (endAt === null) return { phase: "idle" };
  if (now < endAt) return { phase: "running", remainingMs: endAt - now };
  if (now < endAt + ALARM_MS) return { phase: "alarm" };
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
      if (endAt !== null) setEnd(null);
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

/** Cuenta atrás fija arriba en toda la app y parpadeo de los bordes al acabar. */
export function RestTimerOverlay() {
  const state = useRestTimer();
  const running = state.phase === "running";
  // Mientras corre, la franja superior crece para que la cuenta atrás no tape el contenido.
  useEffect(() => {
    document.documentElement.classList.toggle("timer-on", running);
    return () => document.documentElement.classList.remove("timer-on");
  }, [running]);
  if (state.phase === "running") {
    return (
      <div class="rest-timer" role="timer" aria-label="Descanso" data-testid="rest-timer">
        <span class="rest-timer-time" aria-live="off" data-testid="rest-timer-time">
          {formatRemaining(state.remainingMs)}
        </span>
        <button class="rest-timer-stop" onClick={stopRestTimer} aria-label="Parar el descanso" data-testid="rest-timer-stop">
          <span aria-hidden="true" />
        </button>
      </div>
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
      />
    );
  }
  return null;
}
