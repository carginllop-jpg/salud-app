import { isStandalone } from "../platform";

/**
 * En iOS, Safari y la app añadida a la pantalla de inicio guardan los datos por separado.
 * Hay que instalarla antes de registrar nada para que los datos queden en la app.
 */
export function InstallHint() {
  if (isStandalone()) return null;
  return (
    <div class="install-hint" role="note" data-testid="install-hint">
      <strong>Instálala antes de usarla</strong>
      <ol>
        <li>
          Pulsa <b>Compartir</b> (el cuadrado con la flecha hacia arriba) en Safari.
        </li>
        <li>
          Elige <b>Añadir a pantalla de inicio</b> y luego <b>Añadir</b>.
        </li>
        <li>Abre «Salud» desde el icono nuevo.</li>
      </ol>
      <p>Lo que registres aquí en Safari no aparecerá en la app instalada: iOS los guarda por separado.</p>
    </div>
  );
}
