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
        <span class="rest-timer-frame" aria-hidden="true" />
        <AngrySeal />
      </div>
    );
  }
  return null;
}

/**
 * Foca enfadada que da latigazos hacia la pantalla para que sigas entrenando. Sin texto: solo el dibujo animado
 * (el brazo con el látigo, el chasquido y una sacudida al golpear).
 */
function AngrySeal() {
  return (
    <div class="seal" aria-hidden="true" data-testid="rest-timer-seal">
      <svg class="seal-svg" viewBox="0 0 220 220" width="240" height="240">
        {/* Sombra */}
        <ellipse cx="105" cy="200" rx="70" ry="9" fill="#000" opacity="0.18" />
        {/* Aleta izquierda, apoyada */}
        <path d="M48 160 C 22 170, 18 190, 40 192 C 56 193, 66 180, 70 168 Z" fill="#6f7c8a" />
        {/* Cuerpo y cola */}
        <path d="M60 120 C 40 160, 50 196, 105 198 C 160 200, 180 180, 176 150 C 172 122, 150 108, 105 106 C 85 106, 68 110, 60 120 Z" fill="#8494a5" />
        <path d="M150 190 C 170 196, 196 194, 204 182 C 190 180, 178 176, 166 176 Z" fill="#6f7c8a" />
        <ellipse cx="108" cy="160" rx="38" ry="30" fill="#b7c3cf" />
        {/* Cabeza */}
        <circle cx="105" cy="78" r="46" fill="#8494a5" />
        {/* Cejas fruncidas */}
        <path d="M66 52 L 98 64" stroke="#2b2f36" stroke-width="7" stroke-linecap="round" />
        <path d="M144 52 L 112 64" stroke="#2b2f36" stroke-width="7" stroke-linecap="round" />
        {/* Ojos */}
        <ellipse cx="86" cy="74" rx="10" ry="11" fill="#fff" />
        <ellipse cx="124" cy="74" rx="10" ry="11" fill="#fff" />
        <circle class="seal-pupil" cx="88" cy="77" r="5.5" fill="#111" />
        <circle class="seal-pupil" cx="122" cy="77" r="5.5" fill="#111" />
        {/* Mejillas rojas de rabia */}
        <ellipse cx="72" cy="96" rx="9" ry="5" fill="#e5484d" opacity="0.55" />
        <ellipse cx="138" cy="96" rx="9" ry="5" fill="#e5484d" opacity="0.55" />
        {/* Hocico, nariz, bigotes y boca enfadada */}
        <ellipse cx="96" cy="98" rx="14" ry="11" fill="#b7c3cf" />
        <ellipse cx="114" cy="98" rx="14" ry="11" fill="#b7c3cf" />
        <ellipse cx="105" cy="89" rx="8" ry="5.5" fill="#1d2127" />
        <g stroke="#2b2f36" stroke-width="2" stroke-linecap="round">
          <path d="M84 96 L 58 90" />
          <path d="M84 101 L 58 104" />
          <path d="M126 96 L 152 90" />
          <path d="M126 101 L 152 104" />
        </g>
        <path d="M95 113 Q 105 105, 115 113" stroke="#1d2127" stroke-width="3.5" fill="none" stroke-linecap="round" />
        {/* Aleta derecha con el látigo: gira desde el hombro para golpear */}
        <g class="seal-arm">
          <path d="M148 128 C 160 112, 172 96, 182 88 C 190 84, 194 92, 188 100 C 178 114, 166 130, 156 138 Z" fill="#6f7c8a" />
          <rect x="180" y="66" width="9" height="30" rx="4" transform="rotate(20 184 81)" fill="#7a4a21" />
          <path class="seal-whip" d="M190 68 C 200 40, 182 16, 150 14 C 120 12, 96 26, 70 18 C 52 12, 40 4, 30 10" stroke="#5a3415" stroke-width="4" fill="none" stroke-linecap="round" />
          {/* Chasquido al golpear */}
          <g class="seal-crack" stroke="#ffd60a" stroke-width="5" stroke-linecap="round">
            <path d="M30 10 L 6 0" />
            <path d="M30 10 L 4 22" />
            <path d="M30 10 L 22 -12" />
            <path d="M30 10 L 46 -10" />
          </g>
        </g>
      </svg>
    </div>
  );
}
