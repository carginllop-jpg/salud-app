import type { ComponentChildren } from "preact";
import { goBack, type Route } from "./router";

export function Screen(props: {
  title: string;
  route?: Route;
  leading?: ComponentChildren;
  trailing?: ComponentChildren;
  /** Contenido que se queda fijo bajo la barra superior al hacer scroll. */
  subheader?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <div class="screen">
      <header class="header">
        <div class="topbar">
          <div class="topbar-side">
            {props.leading ??
              (props.route ? (
                <button class="link-button" onClick={() => goBack(props.route!)} aria-label="Volver">
                  ‹ Volver
                </button>
              ) : null)}
          </div>
          <h1 class="topbar-title">{props.title}</h1>
          <div class="topbar-side topbar-trailing">{props.trailing}</div>
        </div>
        {props.subheader ? <div class="subheader">{props.subheader}</div> : null}
      </header>
      <main class="content">{props.children}</main>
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
