import { useState } from "preact/hooks";
import { DESSERT_FRUIT_SWAPS, DIET, dessertComponents, FOOD_CATEGORY_EMOJI, FOOD_CATEGORY_LABELS, foodEmoji, type DietNoteSeed } from "../domain/catalog";
import { dietAlternatives, householdApproximation, mealKeyForTime, shortHouseholdLabel } from "../domain/planning";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";
import { goBack } from "../ui/router";

function NoteRows(props: { notes: DietNoteSeed[]; emoji?: string }) {
  return (
    <Card>
      {props.notes.map((note) => {
        const approximation =
          note.grams !== undefined ? householdApproximation(note.grams, note.gramsPerTablespoon, note.gramsPerTeaspoon) : null;
        // Solo la cantidad casera: la explicación larga del plan no cabe en una línea.
        const detail = approximation ? `${shortHouseholdLabel(approximation)} (sal fina)` : null;
        const value = note.value === "" ? "—" : note.value;
        // Los valores largos van debajo del título en lugar de partir ambos en varias líneas.
        const stacked = value !== undefined && value.length > 14;
        const title = (
          <span>
            <span class="note-emoji" aria-hidden="true">
              {props.emoji ?? foodEmoji(note.title)}
            </span>
            {note.title}
          </span>
        );
        return (
          <div key={note.key} class="kv">
            {stacked ? (
              <>
                {title}
                <div class="strong">{value}</div>
              </>
            ) : (
              <div class="row-between">
                {title}
                {value !== undefined ? <span class="mono strong nowrap">{value}</span> : null}
              </div>
            )}
            {detail ? <p class="footnote one-line">{detail}</p> : null}
          </div>
        );
      })}
    </Card>
  );
}

/** Postre del plan, con cambios de fruta equivalentes para los frutos rojos. */
function DessertCard() {
  return (
    <div class="card group-card group-fruitVegetable" data-testid="dessert">
      {dessertComponents().map((component) => (
        <div key={component.food}>
          <div class="food-row">
            <span class="food-emoji" aria-hidden="true">
              {foodEmoji(component.food)}
            </span>
            <div class="food">
              {component.food} · {component.grams} g
            </div>
          </div>
          {/frutos rojos/i.test(component.food) ? (
            <div class="swaps">
              <p class="footnote one-line">o cambia los frutos rojos por (≈ 5 g hidratos):</p>
              {DESSERT_FRUIT_SWAPS.map((swap) => (
                <div class="food-row swap-row" key={swap.food}>
                  <span class="food-emoji" aria-hidden="true">
                    {foodEmoji(swap.food)}
                  </span>
                  <div>
                    <div>
                      {swap.food} · {swap.grams} g
                    </div>
                    <p class="footnote one-line">
                      {swap.portion} · {swap.note}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function Diet() {
  // Se abre en la comida que toca según la hora.
  const [mealKey, setMealKey] = useState(() => {
    const current = mealKeyForTime(new Date());
    return DIET.meals.some((meal) => meal.key === current) ? current : (DIET.meals[0]?.key ?? "");
  });
  const meal = DIET.meals.find((item) => item.key === mealKey);
  const section = (name: string) => DIET.notes.filter((note) => note.section === name);
  const supplementIntro = section("supplementInfo")[0]?.body;
  const route = { name: "diet" } as const;
  const index = DIET.meals.findIndex((item) => item.key === mealKey);

  const selectMeal = (key: string) => {
    if (key === mealKey) return;
    setMealKey(key);
    window.scrollTo(0, 0);
  };

  // Deslizar a la izquierda pasa a la comida siguiente; a la derecha, a la anterior.
  // Desde la primera comida, deslizar a la derecha vuelve atrás como en el resto de vistas.
  const next = DIET.meals[index + 1];
  const previous = DIET.meals[index - 1];

  return (
    <Screen
      title="COMIDA"
      hideTitle
      route={route}
      onSwipeLeft={next ? () => selectMeal(next.key) : undefined}
      swipeLeftLabel="Comida siguiente"
      onSwipeRight={previous ? () => selectMeal(previous.key) : () => goBack(route)}
      swipeRightLabel={previous ? "Comida anterior" : "Volver"}
      subheader={
        <ChipPicker
          label="Comida del día"
          options={DIET.meals.map((item) => ({ id: item.key, label: item.name }))}
          value={mealKey}
          onChange={selectMeal}
          testId="meal"
        />
      }
    >
      <div class="stack" data-testid="diet-swipe">
      {meal ? (
        <>
          {meal.categories.map((category) => (
            <section key={category.key} class={`food-group group-${category.kind}`} data-testid={`group-${category.kind}`}>
              <h2 class="group-title">
                <span class="group-emoji" aria-hidden="true">
                  {FOOD_CATEGORY_EMOJI[category.kind]}
                </span>
                {FOOD_CATEGORY_LABELS[category.kind]}
              </h2>
              <div class="card group-card">
                {dietAlternatives(category.alternatives).map((alternative) => (
                  <div key={alternative.index}>
                    {alternative.index > 0 ? (
                      <div class="or" aria-hidden="true">
                        o
                      </div>
                    ) : null}
                    <div class="food-row">
                      <span class="food-emoji" aria-hidden="true">
                        {foodEmoji(category.alternatives[alternative.index]?.[0]?.food ?? "")}
                      </span>
                      <div>
                        <div class="food">{alternative.text}</div>
                        {alternative.details.map((detail) => (
                          <p class="footnote one-line" key={detail}>
                            {detail}
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : null}

      <SectionLabel text="Hidratación y sal" />
      <NoteRows notes={section("hydration")} />

      <SectionLabel text="Postre" />
      <DessertCard />

      <SectionLabel text="Suplementación · plan original" />
      <NoteRows notes={section("supplement")} emoji="💊" />
      {supplementIntro ? <p class="footnote one-line">(*) opcional · el resto, por salud</p> : null}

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

      <p class="footnote one-line">Plan de DIETA.pdf · no es consejo médico</p>
      </div>
    </Screen>
  );
}
