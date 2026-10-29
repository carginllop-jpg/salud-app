import { TRAINING, REST_DAY_ACTIVITY } from "../domain/catalog";
import { Card, SectionLabel } from "../ui/components";

export function RestActivity() {
  const cardio = TRAINING.activity.find((item) => item.key === "activity.cardio-liss");
  return <>
    <SectionLabel text="Cardio" />
    {cardio ? <Card><h3 class="exercise-name">{cardio.title}</h3><p class="mono strong">{cardio.value?.replace(/\s+en día de entrenamiento$/, "")}</p>{cardio.body ? <p>{cardio.body}</p> : null}</Card> : null}
    <Card><h3 class="exercise-name">Pasos del día</h3><p class="mono">{REST_DAY_ACTIVITY}</p></Card>
  </>;
}
