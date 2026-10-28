import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { goBack, type Route } from "./router";

const SWIPE_MIN_DISTANCE = 70;
/** A partir de este desplazamiento horizontal el gesto se considera de navegación. */
const SWIPE_LOCK_DISTANCE = 10;

/** Los gestos que empiezan en campos de texto o en filas que se desplazan a los lados no navegan. */
function ignoresSwipe(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, select, textarea")) return true;
  const row = target.closest<HTMLElement>(".chips");
  return row !== null && row.scrollWidth > row.clientWidth + 1;
}

/**
 * Pantalla sin barra superior. Se navega deslizando: a la derecha vuelve atrás (o lo que indique
 * `onSwipeRight`) y a la izquierda ejecuta `onSwipeLeft`. Para VoiceOver hay botones equivalentes
 * visualmente ocultos.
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
  /** Contenido que se queda fijo arriba al hacer scroll. */
  subheader?: ComponentChildren;
  contentClass?: string;
  children: ComponentChildren;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const screen = useRef<HTMLDivElement>(null);

  // En cuanto el gesto es claramente horizontal se bloquea el scroll vertical de iOS. Si no, iOS
  // arranca un scroll con inercia y el primer toque en la pantalla nueva solo sirve para frenarlo.
  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    let origin: { x: number; y: number } | null = null;
    let horizontal = false;
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      origin = touch && event.touches.length === 1 && !ignoresSwipe(event.target) ? { x: touch.clientX, y: touch.clientY } : null;
      horizontal = false;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!origin || !touch) return;
      const dx = Math.abs(touch.clientX - origin.x);
      const dy = Math.abs(touch.clientY - origin.y);
      if (!horizontal && dx > SWIPE_LOCK_DISTANCE && dx > dy * 1.5) horizontal = true;
      if (horizontal && event.cancelable) event.preventDefault();
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
    };
  }, []);
  const right = props.onSwipeRight ?? (props.route ? () => goBack(props.route!) : undefined);
  const left = props.onSwipeLeft;

  const end = (x: number, y: number) => {
    const origin = start.current;
    start.current = null;
    if (!origin) return;
    const dx = x - origin.x;
    const dy = y - origin.y;
    if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx > 0) right?.();
    else left?.();
  };

  return (
    <div
      ref={screen}
      class="screen"
      data-testid="screen"
      onPointerDown={(event) => {
        start.current = ignoresSwipe(event.target) ? null : { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => end(event.clientX, event.clientY)}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      <header class={`header${props.subheader ? "" : " header-bare"}`}>
        {props.subheader ? <div class="subheader">{props.subheader}</div> : null}
      </header>
      <nav class="sr-only" aria-label="Navegación">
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
      <main class={`content${props.contentClass ? ` ${props.contentClass}` : ""}`}>
        {props.hideTitle ? null : <h1 class="page-title">{props.title}</h1>}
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

export function ChipPicker<T extends string>(props: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  testId?: string;
}) {
  return (
    <div class="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          key={option.id}
          role="radio"
          aria-checked={option.id === props.value}
          class={`chip${option.id === props.value ? " chip-selected" : ""}`}
          onClick={() => props.onChange(option.id)}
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
