import { useState } from "preact/hooks";
import { editableNumber, parseDecimal } from "../domain/numbers";
import type { AccentColor, Theme, WeightUnit } from "../domain/types";
import { ACCENT_COLORS } from "../theme";
import { useStore } from "../ui/context";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";
import { navigate } from "../ui/router";
import { CloudSection } from "./CloudSection";

export function Settings() {
  const store = useStore();
  const [sealText, setSealText] = useState(editableNumber(store.settings.sealEquivalentKg));
  const [sealMessage, setSealMessage] = useState<string | null>(null);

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

  return (
    <Screen title="Ajustes" route={{ name: "settings" }}>
      <SectionLabel text="Tema" />
      <ChipPicker<Theme>
        label="Tema"
        options={[
          { id: "system", label: "AUTO" },
          { id: "light", label: "CLARO" },
          { id: "dark", label: "OSCURO" },
        ]}
        value={store.settings.theme}
        onChange={(theme) => void store.updateTheme(theme)}
        testId="theme"
      />
      <p class="footnote">AUTO sigue el modo claro u oscuro del iPhone.</p>

      <SectionLabel text="Color" />
      <div class="accent-picker" role="radiogroup" aria-label="Color de la app">
        {(Object.keys(ACCENT_COLORS) as AccentColor[]).map((accent) => (
          <button
            key={accent}
            class="accent-swatch"
            role="radio"
            aria-checked={store.settings.accent === accent}
            aria-label={ACCENT_COLORS[accent].label}
            title={ACCENT_COLORS[accent].label}
            style={{ background: ACCENT_COLORS[accent].light }}
            onClick={() => void store.updateAccent(accent)}
            data-testid={`accent-${accent}`}
          />
        ))}
      </div>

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
      <p class="footnote">Se guarda siempre en kg; solo cambia cómo se muestra.</p>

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
      <p class="footnote">Depende de especie, sexo y edad: es un dato lúdico.</p>

      <CloudSection />

      <button
        class="secondary-button switch-profile"
        onClick={() => {
          navigate({ name: "home" }, { replace: true });
          void store.selectProfile(null);
        }}
        data-testid="settings-switch-profile"
      >
        CAMBIAR DE PERFIL
      </button>
    </Screen>
  );
}
