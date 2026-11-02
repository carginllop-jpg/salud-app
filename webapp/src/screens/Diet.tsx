import { useState } from "preact/hooks";
import {
  DESSERT_FRUIT_SWAPS,
  dietForProfile,
  dessertComponents,
  FOOD_CATEGORY_LABELS,
  foodEmoji,
  inSeason,
  seasonalAlternatives,
  supplementsForMeal,
  type DietNoteSeed,
  type DietPlan,
} from "../domain/catalog";
import { dietAlternatives, householdApproximation, mealKeyForTime, shortHouseholdLabel } from "../domain/planning";
import type { Profile } from "../domain/types";
import { Card, ChipPicker, SectionLabel, Screen } from "../ui/components";

function NoteRows(props: { notes: DietNoteSeed[]; emoji?: string }) {
  return (
    <Card>
      {props.notes.map((note) => {
        const approximation =
          note.grams !== undefined ? householdApproximation(note.grams, note.gramsPerTablespoon, note.gramsPerTeaspoon) : null;
        // Solo la cantidad casera, en pequeño junto al título.
        const detail = approximation ? shortHouseholdLabel(approximation) : null;
        const value = note.value === "" ? "—" : note.value;
        // Los valores largos van debajo del título en lugar de partir ambos en varias líneas; sin título, siempre a la derecha.
        const stacked = value !== undefined && value.length > 14 && note.title !== "";
        const title = (
          <span>
            <span class="note-emoji" aria-hidden="true">
              {props.emoji ?? foodEmoji(note.title)}
            </span>
            {note.title}
            {detail ? <span class="portion">{detail}</span> : null}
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
          </div>
        );
      })}
    </Card>
  );
}

/** Separador entre opciones («o») o entre componentes que se suman («+»). */
function Joiner(props: { text: "o" | "+" }) {
  return (
    <div class="or" aria-hidden="true">
      {props.text}
    </div>
  );
}

/** Peso en grande y medida casera en pequeño a su derecha, en la misma línea. */
function FoodText(props: { text: string; portion?: string | null }) {
  return (
    <div class="food food-line">
      <span>{props.text}</span>
      {props.portion ? <span class="portion">{props.portion}</span> : null}
    </div>
  );
}

function FoodLine(props: { food: string; text: string; portion?: string; detail?: string }) {
  return (
    <div class="food-row">
      <span class="food-emoji" aria-hidden="true">
        {foodEmoji(props.food)}
      </span>
      <div>
        <FoodText text={props.text} portion={props.portion} />
        {props.detail ? <p class="footnote one-line">{props.detail}</p> : null}
      </div>
    </div>
  );
}

/** Postre: kéfir + fruta (frutos rojos o sus cambios equivalentes) + frutos secos, en una sola columna. */
function DessertCard(props: { date: Date; plan: DietPlan }) {
  const swaps = DESSERT_FRUIT_SWAPS.filter((swap) => inSeason(swap.food, props.date));
  return (
    <div class="card group-card" data-testid="dessert">
      {dessertComponents(props.plan).map((component, index) => (
        <div key={component.food}>
          {index > 0 ? <Joiner text="+" /> : null}
          <FoodLine food={component.food} text={`${component.food} · ${component.grams} g`} />
          {/frutos rojos/i.test(component.food)
            ? swaps.map((swap) => (
                <div key={swap.food}>
                  <Joiner text="o" />
                  <FoodLine food={swap.food} text={`${swap.food} · ${swap.grams} g`} portion={swap.portion} />
                </div>
              ))
            : null}
        </div>
      ))}
    </div>
  );
}

export function Diet(props: { profile: Profile }) {
  const plan = dietForProfile(props.profile.id);
  // Se abre en la comida que toca según la hora.
  const [mealKey, setMealKey] = useState(() => {
    const current = mealKeyForTime(new Date());
    return plan.meals.some((meal) => meal.key === current) ? current : (plan.meals[0]?.key ?? "");
  });
  const meal = plan.meals.find((item) => item.key === mealKey);
  const today = new Date();
  const section = (name: string) => plan.notes.filter((note) => note.section === name);
  const route = { name: "diet" } as const;
  const index = plan.meals.findIndex((item) => item.key === mealKey);

  const selectMeal = (key: string) => {
    if (key === mealKey) return;
    setMealKey(key);
    window.scrollTo(0, 0);
  };

  // Arrastrar a la izquierda pasa a la comida siguiente y a la derecha a la anterior, en bucle (de la cena al
  // desayuno y al revés). Solo desde el borde izquierdo se vuelve al menú principal.
  const next = plan.meals[(index + 1) % plan.meals.length];
  const previous = plan.meals[(index - 1 + plan.meals.length) % plan.meals.length];

  return (
    <Screen
      title="COMIDA"
      hideTitle
      route={route}
      onSwipeLeft={next ? () => selectMeal(next.key) : undefined}
      swipeLeftLabel="Comida siguiente"
      onSwipeRight={previous ? () => selectMeal(previous.key) : undefined}
      swipeRightLabel="Comida anterior"
      edgeBack
      dragContent
      subheader={
        <ChipPicker
          label="Comida del día"
          options={plan.meals.map((item) => ({ id: item.key, label: item.name }))}
          value={mealKey}
          onChange={selectMeal}
          variant="outline"
          testId="meal"
        />
      }
    >
      <div class="stack" data-testid="diet-swipe">
        {meal ? (
          <>
            {meal.categories.map((category) => {
              const alternatives = seasonalAlternatives(category.alternatives, today);
              return (
                <section key={category.key} class={`food-group group-${category.kind}`} data-testid={`group-${category.kind}`}>
                  <h2 class="group-title">{category.kind === "fruitVegetable" && (mealKey === "comida" || mealKey === "cena") ? "Verdura" : FOOD_CATEGORY_LABELS[category.kind]}</h2>
                  <div class="card group-card">
                    {dietAlternatives(alternatives).map((alternative) => (
                      <div key={alternative.index}>
                        {alternative.index > 0 ? (
                          <div class="or" aria-hidden="true">
                            o
                          </div>
                        ) : null}
                        <div class="food-row">
                          <span class="food-emoji" aria-hidden="true">
                            {foodEmoji(alternatives[alternative.index]?.[0]?.food ?? "")}
                          </span>
                          <div>
                            <FoodText text={alternative.text} portion={alternative.portion} />
                            {alternative.details.map((detail) => (
                              <p class={category.kind === "fruitVegetable" ? "footnote" : "footnote one-line"} key={detail}>
                                {detail}
                              </p>
                            ))}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        ) : null}

        {/* Ambos perfiles toman el postre solo en la cena. */}
        {(plan.dessertMealKeys ?? ["comida", "cena"]).includes(mealKey) ? (
          <section class="food-group group-dessert" data-testid="group-dessert">
            <h2 class="group-title">Postre</h2>
            <DessertCard date={today} plan={plan} />
          </section>
        ) : null}

        <SectionLabel text="Hidratación y sal" />
        <NoteRows notes={section("hydration")} />

        <SectionLabel text="Suplementación · plan original" />
        <NoteRows notes={supplementsForMeal(mealKey, plan)} emoji="💊" />

        <SectionLabel text="Pautas añadidas" />
        <Card>
          {section("guideline").map((note) => (
            <p key={note.key}>{note.title}</p>
          ))}
        </Card>
      </div>
    </Screen>
  );
}
