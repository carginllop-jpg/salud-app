import { useState } from "preact/hooks";
import { formatDayTime } from "../domain/dates";
import { useCloud } from "../ui/context";
import { Card, SectionLabel } from "../ui/components";

/** Ajustes → Nube: activar, recuperar con clave y ver el estado de la sincronización. */
export function CloudSection() {
  const cloud = useCloud();
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  if (!cloud || !cloud.available) return null;

  const run = async (action: () => Promise<void>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ text: done, error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(cloud.recoveryKey ?? "");
      setMessage({ text: "Clave copiada. Pégala en Notas o en tu gestor de contraseñas.", error: false });
    } catch {
      setMessage({ text: "No se pudo copiar: mantén pulsada la clave para seleccionarla.", error: true });
    }
  };

  const status = cloud.status;
  const statusText =
    status.kind === "syncing"
      ? "Sincronizando…"
      : status.kind === "offline"
        ? `Sin conexión · ${cloud.pendingCount} cambios se subirán solos`
        : status.kind === "error"
          ? status.message
          : `✓ Al día${cloud.lastSyncAt ? ` · ${formatDayTime(new Date(cloud.lastSyncAt))}` : ""}`;

  return (
    <>
      <SectionLabel text="Nube" dot />
      <Card>
        {cloud.enabled ? (
          <>
            <p class={status.kind === "error" ? "error-text" : "strong"} data-testid="cloud-status">
              {statusText}
            </p>
            <p class="footnote">Cada cambio se guarda aquí al momento y se sube a la nube en cuanto hay internet.</p>
            <button class="primary-button" disabled={busy} onClick={() => void run(() => cloud.sync(), "Sincronizado.")} data-testid="cloud-sync">
              Sincronizar ahora
            </button>
            <button class="secondary-button" onClick={() => setShowKey(!showKey)} data-testid="cloud-show-key">
              {showKey ? "Ocultar clave de recuperación" : "Ver clave de recuperación"}
            </button>
            {showKey ? (
              <>
                <code class="recovery-key" data-testid="cloud-key-value">
                  {cloud.recoveryKey}
                </code>
                <button class="secondary-button" onClick={() => void copyKey()}>
                  Copiar clave
                </button>
                <p class="footnote">
                  Guárdala en Notas o en un gestor de contraseñas. Con ella recuperas tus datos en otro móvil. No la compartas: da
                  acceso a tus datos.
                </p>
              </>
            ) : null}
            <button
              class="secondary-button danger"
              onClick={() => {
                if (window.confirm("¿Dejar de sincronizar este dispositivo? Tus datos siguen aquí y en la nube.")) {
                  void run(() => cloud.disconnect(), "Este dispositivo ya no sincroniza.");
                }
              }}
            >
              Desconectar este dispositivo
            </button>
          </>
        ) : (
          <>
            <p>Guarda tus datos en la nube para no perderlos si pierdes el móvil y para verlos desde otro dispositivo.</p>
            <button
              class="primary-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await cloud.activate();
                  setShowKey(true);
                }, "Copia en la nube activada. Guarda la clave de recuperación.")
              }
              data-testid="cloud-activate"
            >
              Activar copia en la nube
            </button>
            <label class="field">
              <span class="field-label">¿YA TIENES UNA CLAVE? (OTRO MÓVIL)</span>
              <input
                class="big-input mono"
                autoComplete="off"
                autoCapitalize="off"
                spellcheck={false}
                value={keyInput}
                onInput={(event) => setKeyInput(event.currentTarget.value)}
                data-testid="cloud-key"
              />
            </label>
            <button
              class="secondary-button"
              disabled={busy || keyInput.trim() === ""}
              onClick={() => void run(() => cloud.recover(keyInput), "Datos recuperados y fusionados con los de este dispositivo.")}
              data-testid="cloud-recover"
            >
              Recuperar con clave
            </button>
          </>
        )}
        {message ? <p class={message.error ? "error-text" : "ok-text"}>{message.text}</p> : null}
      </Card>
    </>
  );
}
