import { useEffect, useState } from "preact/hooks";
import { editableNumber, parseDecimal } from "../domain/numbers";
import type { AccentColor, Theme } from "../domain/types";
import { ACCENT_COLORS } from "../theme";
import { useStore } from "../ui/context";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";
import { navigate } from "../ui/router";
import { CloudSection } from "./CloudSection";

export function Settings() {
  const store = useStore();
  const [sealText, setSealText] = useState(editableNumber(store.settings.sealEquivalentKg));
  const [sealFeedback, setSealFeedback] = useState<"saved" | "error" | null>(null);

  useEffect(() => {
    if (!sealFeedback) return;
    const timer = setTimeout(() => setSealFeedback(null), 4_000);
    return () => clearTimeout(timer);
  }, [sealFeedback]);

  const saveSeal = () => {
    const value = parseDecimal(sealText);
    try {
      if (value === null) throw new Error("Número no válido.");
      void store.updateSealEquivalent(value);
      setSealFeedback("saved");
    } catch {
      setSealFeedback("error");
    }
  };

  return (
    <Screen title="Ajustes" route={{ name: "settings" }}>
      <SectionLabel text="Tema" />
      <ChipPicker<Theme>
        label="Tema"
        options={[
          { id: "system", label: "AUTOMÁTICO" },
          { id: "light", label: "CLARO" },
          { id: "dark", label: "OSCURO" },
        ]}
        value={store.settings.theme}
        onChange={(theme) => void store.updateTheme(theme)}
        testId="theme"
      />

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

      <SectionLabel text="Focas · equivalencia recreativa" />
      <Card>
        <div class="seal-row">
          <label class="seal-field">
            <span class="field-label">1 FOCA =</span>
            <input
              class="big-input seal-input"
              inputMode="decimal"
              value={sealText}
              onInput={(event) => setSealText(event.currentTarget.value)}
              aria-label="Kilos de la equivalencia"
              data-testid="seal-input"
            />
            <span class="field-label">KG</span>
          </label>
          <button
            class={`secondary-button seal-save${sealFeedback === "saved" ? " button-saved" : sealFeedback === "error" ? " button-error" : ""}`}
            onClick={saveSeal}
            data-testid="seal-save"
          >
            {sealFeedback === "saved" ? "Guardado ✓" : sealFeedback === "error" ? "No válido" : "Guardar"}
          </button>
        </div>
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
