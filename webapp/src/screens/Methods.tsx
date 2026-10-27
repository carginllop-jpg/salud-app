import { TRAINING } from "../domain/catalog";
import { Card, SectionLabel, Screen } from "../ui/components";

export function Methods() {
  return (
    <Screen title="Métodos" route={{ name: "methods" }}>
      <SectionLabel text="Doble progresión" dot />
      <Card>
        {TRAINING.rules.map((rule) => (
          <div key={rule.key}>
            <strong>{rule.title}</strong>
            <p>{rule.body}</p>
          </div>
        ))}
      </Card>

      <SectionLabel text="Métodos" />
      {TRAINING.methods.map((method) => (
        <details class="card details" key={method.key}>
          <summary>{method.title}</summary>
          <ol class="steps">
            {method.steps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </details>
      ))}
      <p class="footnote">Jumpset y SST se explican en el plan, pero el documento no los asigna claramente a ningún ejercicio.</p>

      <SectionLabel text="NEAT y cardio" />
      <Card>
        {TRAINING.activity.map((item) => (
          <div key={item.key} class="kv">
            <div class="row-between">
              <span>{item.title}</span>
              <span class="mono">{item.value}</span>
            </div>
            {item.body ? <p class="footnote">{item.body}</p> : null}
          </div>
        ))}
      </Card>

      <SectionLabel text="Distribución semanal" />
      <Card>
        {TRAINING.weeklySchedule.map((day) => (
          <div key={day.key} class="row-between kv">
            <span>{day.title}</span>
            <span class={`mono ${day.value === "Descanso" ? "muted" : "accent"}`}>{day.value}</span>
          </div>
        ))}
      </Card>
    </Screen>
  );
}
