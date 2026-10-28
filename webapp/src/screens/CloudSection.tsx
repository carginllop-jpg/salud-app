import { formatDayTime } from "../domain/dates";
import { useCloud } from "../ui/context";
import { Card, SectionLabel } from "../ui/components";

/** Ajustes → Nube: solo el estado. La copia se activa sola al abrir la app (ver `CloudSync.connect`). */
export function CloudSection() {
  const cloud = useCloud();
  if (!cloud || !cloud.available) return null;

  const status = cloud.status;
  const statusText = !cloud.enabled
    ? "Activando la copia en la nube…"
    : status.kind === "syncing"
      ? "Sincronizando…"
      : status.kind === "offline"
        ? `Sin conexión · ${cloud.pendingCount} cambios se subirán solos`
        : status.kind === "error"
          ? status.message
          : "✓ Al día · copia en la nube activada";

  return (
    <>
      <SectionLabel text="Nube" dot />
      <Card>
        <p class={status.kind === "error" ? "error-text" : "strong"} data-testid="cloud-status">
          {statusText}
        </p>
        {cloud.enabled && cloud.lastSyncAt ? (
          <p class="footnote" data-testid="cloud-last-sync">
            Última sincronización: {formatDayTime(new Date(cloud.lastSyncAt))}
          </p>
        ) : null}
        {!cloud.enabled ? <p class="footnote">Se activa sola en cuanto haya conexión.</p> : null}
      </Card>
    </>
  );
}
