import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { goBack, type Route } from "./router";

const SWIPE_MIN_DISTANCE = 70;
/** A partir de este desplazamiento horizontal el gesto se considera de navegación. */
const SWIPE_LOCK_DISTANCE = 10;
/** Un gesto que empieza a menos de esta distancia del borde izquierdo es «volver atrás». */
export const EDGE_WIDTH = 28;

/** Los gestos que empiezan en campos de texto o en filas que se desplazan a los lados no navegan. */
function ignoresSwipe(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, select, textarea")) return true;
  // Hojas encima de la pantalla (la «i»): gestionan su propio gesto de volver.
  if (target.closest("[data-own-swipe]")) return true;
  const row = target.closest<HTMLElement>(".chips");
  return row !== null && row.scrollWidth > row.clientWidth + 1;
}

/**
 * Pantalla sin barra superior. Se navega deslizando: a la derecha vuelve atrás (o lo que indique
 * `onSwipeRight`) y a la izquierda ejecuta `onSwipeLeft`. Para VoiceOver hay botones equivalentes
 * visualmente ocultos. Con `edgeBack`, deslizar desde el borde izquierdo siempre vuelve atrás y
 * el resto de gestos quedan para la vista (p. ej. cambiar de comida); con `dragContent`, el
 * contenido sigue al dedo mientras se arrastra.
 */
export function Screen(props: {
  title: string;
  route?: Route;
  /** Oculta el título grande cuando la vista ya tiene su propia cabecera. */
  hideTitle?: boolean;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  swipeRightLabel?: string;
  swipeLeftLabel?: string;
  /** Algo pequeño a la derecha del título (p. ej. el porcentaje de la sesión). */
  titleAside?: ComponentChildren;
  /** Contenido que se queda fijo arriba al hacer scroll. */
  subheader?: ComponentChildren;
  contentClass?: string;
  edgeBack?: boolean;
  dragContent?: boolean;
  children: ComponentChildren;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const touchActive = useRef(false);
  const finishTouch = useRef<(x: number, y: number) => void>(() => {});
  const screen = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const dragContent = props.dragContent === true;
  const edgeBack = props.edgeBack === true;

  const dragging = useRef(false);

  /** Devuelve el contenido a su sitio; sin animación cuando acaba de cambiar (p. ej. otra comida). */
  const resetDrag = (animated: boolean) => {
    dragging.current = false;
    const element = main.current;
    if (!element || !element.style.transform) return;
    element.style.transition = animated ? "transform 0.18s ease-out" : "none";
    element.style.transform = "";
  };

  // En cuanto el gesto es claramente horizontal se bloquea el scroll vertical de iOS. Si no, iOS
  // arranca un scroll con inercia y el primer toque en la pantalla nueva solo sirve para frenarlo.
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let origin: { x: number; y: number } | null = null;
    let last: { x: number; y: number } | null = null;
    let horizontal = false;
    const onStart = (event: TouchEvent) => {
      // Un toque nuevo nunca empieza con la pantalla desplazada por un gesto anterior.
      resetDrag(false);
      const touch = event.touches[0];
      origin = touch && event.touches.length === 1 && !ignoresSwipe(event.target) ? { x: touch.clientX, y: touch.clientY } : null;
      start.current = origin;
      last = origin;
      touchActive.current = origin !== null;
      horizontal = false;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (event.touches.length !== 1) {
        origin = start.current = null;
        resetDrag(true);
        return;
      }
      if (!origin || !touch) return;
      last = { x: touch.clientX, y: touch.clientY };
      const dx = touch.clientX - origin.x;
      const dy = Math.abs(touch.clientY - origin.y);
      if (!horizontal && Math.abs(dx) > SWIPE_LOCK_DISTANCE && Math.abs(dx) > dy * 1.5) horizontal = true;
      if (!horizontal) return;
      if (event.cancelable) event.preventDefault();
      // El contenido acompaña al dedo (salvo al volver desde el borde).
      if (dragContent && main.current && !(edgeBack && origin.x <= EDGE_WIDTH)) {
        dragging.current = true;
        main.current.style.transition = "none";
        main.current.style.transform = `translateX(${dx * 0.6}px)`;
      }
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches?.[0];
      const point = touch ? { x: touch.clientX, y: touch.clientY } : last;
      // Safari puede cancelar los PointerEvent al comenzar un scroll. TouchEvent continúa
      // hasta levantar el dedo y termina el mismo gesto, sin navegar dos veces.
      if (origin && point && event.touches.length === 0) finishTouch.current(point.x, point.y);
      origin = null;
      start.current = null;
      touchActive.current = false;
      resetDrag(true);
    };
    const onCancel = () => {
      origin = start.current = null;
      touchActive.current = false;
      resetDrag(true);
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    // Si el gesto cambió el contenido (otra comida), el elemento tocado ya no está en la página y su
    // `touchend` no llega a nadie. Por eso el contenido se recoloca también en `pointerup` (que iOS
    // envía antes de redibujar), en cada toque nuevo y en cada redibujado sin arrastre en curso.
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onCancel, { passive: true });
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onCancel);
      resetDrag(false);
    };
  }, [dragContent, edgeBack]);
  useLayoutEffect(() => {
    if (!dragging.current) resetDrag(false);
  });

  const back = props.route ? () => goBack(props.route!) : undefined;
  const right = props.onSwipeRight ?? back;
  const left = props.onSwipeLeft;

  const end = (x: number, y: number) => {
    const origin = start.current;
    start.current = null;
    if (!origin) return;
    const dx = x - origin.x;
    const dy = y - origin.y;
    if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) {
      resetDrag(true);
      return;
    }
    // El gesto navega: el contenido nuevo aparece ya en su sitio.
    resetDrag(false);
    if (dx > 0 && edgeBack && origin.x <= EDGE_WIDTH) back?.();
    else if (dx > 0) right?.();
    else left?.();
  };
  finishTouch.current = end;

  return (
    <div
      ref={screen}
      class="screen"
      data-testid="screen"
      onPointerDown={(event) => {
        start.current = ignoresSwipe(event.target) ? null : { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => end(event.clientX, event.clientY)}
      onPointerCancel={(event) => {
        if (event.pointerType === "touch" && touchActive.current) return;
        start.current = null;
        resetDrag(true);
      }}
    >
      <header class={`header${props.subheader ? "" : " header-bare"}`}>
        {props.subheader ? <div class="subheader">{props.subheader}</div> : null}
      </header>
      <nav class="sr-only" aria-label="Navegación">
        {edgeBack && back ? (
          <button onClick={back} data-testid="nav-back">
            Volver
          </button>
        ) : null}
        {right ? (
          <button onClick={right} data-testid="nav-right">
            {props.swipeRightLabel ?? "Volver"}
          </button>
        ) : null}
        {left ? (
          <button onClick={left} data-testid="nav-left">
            {props.swipeLeftLabel ?? "Siguiente"}
          </button>
        ) : null}
      </nav>
      <main ref={main} class={`content${props.contentClass ? ` ${props.contentClass}` : ""}`}>
        {props.hideTitle ? null : props.titleAside ? (
          <div class="title-row">
            <h1 class="page-title">{props.title}</h1>
            {props.titleAside}
          </div>
        ) : (
          <h1 class="page-title">{props.title}</h1>
        )}
        {props.children}
      </main>
    </div>
  );
}

export function Card(props: { highlighted?: boolean; children: ComponentChildren; class?: string }) {
  return <section class={`card${props.highlighted ? " card-highlight" : ""}${props.class ? ` ${props.class}` : ""}`}>{props.children}</section>;
}

export function SectionLabel(props: { text: string; dot?: boolean }) {
  return (
    <h2 class="section-label">
      {props.dot ? <span class="dot" aria-hidden="true" /> : null}
      {props.text.toUpperCase()}
    </h2>
  );
}

export function Tag(props: { text: string; filled?: boolean }) {
  return <span class={`tag${props.filled ? " tag-filled" : ""}`}>{props.text.toUpperCase()}</span>;
}

/** Tiempo que hay que mantener pulsado un globo para que cuente como pulsación larga. */
const HOLD_MS = 500;
/** Si el dedo se mueve más que esto, es un desplazamiento y no una pulsación larga. */
const HOLD_MAX_MOVE = 10;

export function ChipPicker<T extends string>(props: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  testId?: string;
  /** «outline»: la opción elegida se rodea y se escribe en el color de los detalles, sin rellenar el fondo. */
  variant?: "outline";
  /** Mantener pulsada una opción. Entonces no se elige: solo se llama a `onHold`. */
  onHold?: (value: T) => void;
  /** Opción marcada en rojo, con lo que se lee en VoiceOver tras su nombre. */
  marked?: { id: T; description: string } | null;
}) {
  const { onHold, marked } = props;
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  // Al soltar tras una pulsación larga llega también un `click`, que no debe elegir la opción.
  const held = useRef(false);
  const cancelHold = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => cancelHold, []);
  const holdHandlers = (id: T) =>
    onHold && {
      onPointerDown: (event: PointerEvent) => {
        cancelHold();
        held.current = false;
        if (event.button !== 0 || !event.isPrimary) return;
        const timer = window.setTimeout(() => {
          hold.current = null;
          held.current = true;
          onHold(id);
        }, HOLD_MS);
        hold.current = { timer, x: event.clientX, y: event.clientY };
      },
      onPointerMove: (event: PointerEvent) => {
        const origin = hold.current;
        if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > HOLD_MAX_MOVE) cancelHold();
      },
      onPointerUp: cancelHold,
      onPointerLeave: cancelHold,
      onPointerCancel: cancelHold,
      onContextMenu: (event: Event) => event.preventDefault(),
    };
  return (
    <div class={`chips${props.variant === "outline" ? " chips-outline" : ""}`} role="radiogroup" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          key={option.id}
          role="radio"
          aria-checked={option.id === props.value}
          aria-label={option.id === marked?.id ? `${option.label}, ${marked.description}` : undefined}
          class={`chip${option.id === props.value ? " chip-selected" : ""}${option.id === marked?.id ? " chip-marked" : ""}${onHold ? " chip-hold" : ""}`}
          onClick={() => {
            if (held.current) held.current = false;
            else props.onChange(option.id);
          }}
          {...holdHandlers(option.id)}
          data-testid={props.testId ? `${props.testId}-${option.id}` : undefined}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Stat(props: { caption: string; value: string; unit?: string; footnote?: string | null; testId?: string }) {
  return (
    <div class="stat" data-testid={props.testId}>
      <div class="stat-caption">{props.caption.toUpperCase()}</div>
      <div class="stat-value">
        <span class="mono">{props.value}</span>
        {props.unit ? <span class="stat-unit">{props.unit}</span> : null}
      </div>
      {props.footnote ? <div class="stat-footnote">{props.footnote}</div> : null}
    </div>
  );
}

export function Empty(props: { title: string; message: string }) {
  return (
    <div class="empty">
      <strong>{props.title}</strong>
      <p>{props.message}</p>
    </div>
  );
}

export function Tile(props: { title: string; subtitle: string; icon: string; href: string; testId: string }) {
  return (
    <a class="tile" href={props.href} data-testid={props.testId}>
      <div>
        <div class="tile-title">{props.title}</div>
        <div class="tile-subtitle mono">{props.subtitle}</div>
      </div>
      <span class="tile-icon" aria-hidden="true">
        {props.icon}
      </span>
    </a>
  );
}
