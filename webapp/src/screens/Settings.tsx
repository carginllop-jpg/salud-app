import { useEffect, useState } from "preact/hooks";
import { formatDayTime } from "../domain/dates";
import { editableNumber, parseDecimal } from "../domain/numbers";
import type { Profile, WeightUnit } from "../domain/types";
import { BackupError } from "../data/backup";
import { useStore } from "../ui/context";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";
import { isStandalone, isStoragePersisted } from "../platform";
import { APP_VERSION } from "../version";

async function shareOrDownload(fileName: string, contents: string): Promise<void> {
  const file = new File([contents], fileName, { type: "application/json" });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] }) && navigator.share) {
    await navigator.share({ files: [file], title: "Copia de seguridad de Salud" });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Settings(props: { profile: Profile }) {
  const store = useStore();
  const [sealText, setSealText] = useState(editableNumber(store.settings.sealEquivalentKg));
  const [sealMessage, setSealMessage] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    void isStoragePersisted().then(setPersisted);
  }, []);

  const saveSeal = () => {
    const value = parseDecimal(sealText);
    if (value === null) {
      setSealMessage("Número no válido.");
      return;
    }
    try {
      void store.updateSealEquivalent(value);
      setSealMessage("Guardado.");
    } catch (error) {
      setSealMessage(error instanceof Error ? error.message : String(error));
    }
  };

  const exportBackup = async () => {
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await shareOrDownload(`salud-copia-${stamp}.json`, JSON.stringify(store.exportBackup(), null, 2));
      await store.markBackupDone();
      setBackupMessage({ text: "Copia exportada. Guárdala en Archivos o en iCloud Drive.", error: false });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setBackupMessage({ text: "No se pudo exportar la copia.", error: true });
    }
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const result = await store.importBackup(parsed);
      setBackupMessage({
        text: `Copia importada: ${result.sessions} sesiones, ${result.sets} series y ${result.metrics} mediciones nuevas o más recientes.`,
        error: false,
      });
    } catch (error) {
      setBackupMessage({
        text: error instanceof BackupError || error instanceof SyntaxError ? `No se pudo importar: ${error.message}` : "No se pudo importar la copia.",
        error: true,
      });
    }
  };

  const counts = store.counts();
  return (
    <Screen title="Ajustes" route={{ name: "settings" }}>
      <SectionLabel text="Perfil" />
      <Card>
        <div class="row-between">
          <span>Perfil activo</span>
          <span class="mono">
            {props.profile.name} {props.profile.emoji}
          </span>
        </div>
        <button class="secondary-button" onClick={() => void store.selectProfile(null)} data-testid="settings-switch-profile">
          Cambiar de perfil
        </button>
      </Card>

      <SectionLabel text="Unidades" />
      <ChipPicker<WeightUnit>
        label="Unidad de peso"
        options={[
          { id: "kg", label: "KG" },
          { id: "lb", label: "LB" },
        ]}
        value={store.settings.weightUnit}
        onChange={(unit) => void store.updateWeightUnit(unit)}
      />
      <p class="footnote">Todo se guarda en kilogramos; la unidad solo cambia cómo se muestra y se introduce.</p>

      <SectionLabel text="Focas · equivalencia recreativa" />
      <Card>
        <label class="field">
          <span class="field-label">1 FOCA = (KG)</span>
          <input class="big-input" inputMode="decimal" value={sealText} onInput={(event) => setSealText(event.currentTarget.value)} data-testid="seal-input" />
        </label>
        <button class="secondary-button" onClick={saveSeal}>
          Guardar equivalencia
        </button>
        {sealMessage ? <p class="footnote">{sealMessage}</p> : null}
      </Card>
      <p class="footnote">El peso de una foca depende de la especie, el sexo y la edad. Es un dato lúdico, no zoológico.</p>

      <SectionLabel text="Copia de seguridad" dot />
      <Card>
        <p>
          Tus datos viven solo en este iPhone. Exporta una copia de vez en cuando y guárdala en Archivos o iCloud Drive: sirve para
          recuperarlos si borras la app o cambias de teléfono.
        </p>
        <button class="primary-button" onClick={() => void exportBackup()} data-testid="export-backup">
          Exportar copia
        </button>
        <label class="secondary-button file-button">
          Importar copia
          <input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              void importBackup(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
            data-testid="import-backup"
          />
        </label>
        <p class="footnote">
          Última copia: {store.settings.lastBackupAt ? formatDayTime(new Date(store.settings.lastBackupAt)) : "nunca"}. Importar no
          borra nada: mezcla la copia con lo que ya tienes.
        </p>
        {backupMessage ? <p class={backupMessage.error ? "error-text" : "ok-text"}>{backupMessage.text}</p> : null}
      </Card>

      <SectionLabel text="Estado técnico" />
      <Card class="mono small">
        <div class="row-between">
          <span>Versión</span>
          <span>{APP_VERSION}</span>
        </div>
        <div class="row-between">
          <span>Instalada en inicio</span>
          <span>{isStandalone() ? "sí" : "no (Safari)"}</span>
        </div>
        <div class="row-between">
          <span>Almacenamiento persistente</span>
          <span>{persisted === null ? "…" : persisted ? "sí" : "no"}</span>
        </div>
        <div class="row-between">
          <span>Sesiones / series / mediciones</span>
          <span>
            {counts.sessions} / {counts.sets} / {counts.metrics}
          </span>
        </div>
      </Card>
    </Screen>
  );
}
