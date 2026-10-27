import { useState } from "preact/hooks";
import { DIET, FOOD_CATEGORY_LABELS, type DietNoteSeed } from "../domain/catalog";
import { dietAlternatives, householdApproximation, householdLabel } from "../domain/planning";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";

function NoteRows(props: { notes: DietNoteSeed[] }) {
  return (
    <Card>
      {props.notes.map((note) => {
        const approximation =
          note.grams !== undefined ? householdApproximation(note.grams, note.gramsPerTablespoon, note.gramsPerTeaspoon) : null;
        const detail = [approximation ? householdLabel(approximation) : null, note.body ?? null].filter(Boolean).join(" · ");
        return (
          <div key={note.key} class="kv">
            <div class="row-between">
              <span>{note.title}</span>
              {note.value !== undefined ? <span class="mono strong">{note.value === "" ? "—" : note.value}</span> : null}
            </div>
            {detail ? <p class="footnote">{detail}</p> : null}
          </div>
        );
      })}
    </Card>
  );
}

export function Diet() {
  const [mealKey, setMealKey] = useState(DIET.meals[0]?.key ?? "");
  const meal = DIET.meals.find((item) => item.key === mealKey);
  const section = (name: string) => DIET.notes.filter((note) => note.section === name);
  const supplementIntro = section("supplementInfo")[0]?.body;

  return (
    <Screen title="COMIDA" route={{ name: "diet" }}>
      <ChipPicker
        label="Comida del día"
        options={DIET.meals.map((item) => ({ id: item.key, label: item.name }))}
        value={mealKey}
        onChange={setMealKey}
        testId="meal"
      />

      {meal ? (
        <>
          {meal.categories.map((category, categoryIndex) => (
            <div key={category.key}>
              <SectionLabel text={FOOD_CATEGORY_LABELS[category.kind]} dot={categoryIndex === 0} />
              <Card>
                {dietAlternatives(category.alternatives).map((alternative) => (
                  <div key={alternative.index}>
                    {alternative.index > 0 ? (
                      <div class="or" aria-hidden="true">
                        o
                      </div>
                    ) : null}
                    <div class="food">{alternative.text}</div>
                    {alternative.details.map((detail) => (
                      <p class="footnote" key={detail}>
                        {detail}
                      </p>
                    ))}
                  </div>
                ))}
              </Card>
            </div>
          ))}
          <p class="footnote">
            {meal.name} corresponde a «{meal.sourceLabel}» del plan original.
          </p>
        </>
      ) : null}

      <SectionLabel text="Hidratación y sal" />
      <NoteRows notes={section("hydration")} />

      <SectionLabel text="Postre" />
      <NoteRows notes={section("dessert")} />

      <SectionLabel text="Suplementación · plan original" />
      <NoteRows notes={section("supplement")} />
      {supplementIntro ? <p class="footnote">{supplementIntro}</p> : null}

      <SectionLabel text="Pautas añadidas" />
      <Card>
        {section("guideline").map((note) => (
          <p key={note.key}>{note.title}</p>
        ))}
        {section("note").map((note) => (
          <p key={note.key} class="strong">
            ⚖ {note.title}
          </p>
        ))}
      </Card>

      <p class="footnote">{DIET.disclaimer}</p>
    </Screen>
  );
}
