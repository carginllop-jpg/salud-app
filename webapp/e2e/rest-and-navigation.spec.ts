import { expect, test, type Page } from "@playwright/test";

async function openTraining(page: Page) {
  await page.context().route("https://health-tracker-sync.health-tracker-sync.workers.dev/**", (route) => route.abort());
  await page.clock.setFixedTime(new Date(2026, 9, 26, 10));
  await page.goto("./");
  await page.getByTestId("profile-cristian").click();
  await page.getByTestId("tile-training").click();
}

/** Safari sigue enviando TouchEvent después de cancelar PointerEvent por el scroll. */
async function touchBack(page: Page, cancel = false) {
  await page.evaluate(async (cancel) => {
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
    const target = document.querySelector("main")!;
    const touch = (type: string, x: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const point = { clientX: x, clientY: 180 };
      Object.defineProperty(event, "touches", { value: type === "touchend" || type === "touchcancel" ? [] : [point] });
      Object.defineProperty(event, "changedTouches", { value: [point] });
      target.dispatchEvent(event);
    };
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 4, clientY: 180, pointerType: "touch" }));
    touch("touchstart", 4);
    touch("touchmove", 40);
    target.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerType: "touch" }));
    touch("touchmove", 180);
    touch(cancel ? "touchcancel" : "touchend", 280);
  }, cancel);
}

test("ENTRENE vuelve al menú con gesto táctil de borde aunque iOS cancele el puntero", async ({ page }) => {
  await openTraining(page);
  for (const scroll of [0, 1000, 0]) {
    await page.evaluate((y) => window.scrollTo(0, y), scroll);
    await touchBack(page);
    await expect(page.getByTestId("tile-training")).toBeVisible();
    await page.getByTestId("tile-training").click();
  }
  await touchBack(page, true);
  await expect(page.getByRole("heading", { name: "ENTRENE", exact: true })).toBeVisible();
});

test("los descansos abren abdomen y cardio con los tres GIF y vuelven a ENTRENE", async ({ page }) => {
  await openTraining(page);
  await page.getByTestId("rest-3").click();
  await expect(page.getByRole("heading", { name: "Abdomen y cardio", exact: true })).toBeVisible();
  await expect(page.getByText("3 series por ejercicio", { exact: false })).toBeVisible();
  await expect(page.locator('[data-testid^="weight-"]')).toHaveCount(9);
  await expect(page.getByText("15 min", { exact: true })).toBeVisible();
  await expect(page.getByText("Cardio LISS (100–120 ppm)", { exact: true })).toBeVisible();
  await expect(page.getByText("NEAT 10.000 pasos · ≈ 100 min caminando", { exact: true })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("plancha");
  for (const [index, slug] of ["crunch-maquina-abdominal", "crunch-declinado-disco", "crunch-inverso"].entries()) {
    await page.getByTestId(`rest-info-${index}`).click();
    const dialog = page.getByTestId("exercise-info");
    const image = dialog.locator("img");
    await expect(image).toHaveAttribute("src", new RegExp(slug + ".*\\.gif$"));
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 800 && img.naturalHeight === 1000)).toBe(true);
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Abdomen y cardio", exact: true })).toBeVisible();
  }
  await touchBack(page);
  await expect(page.getByRole("heading", { name: "ENTRENE", exact: true })).toBeVisible();
  await touchBack(page);
  await expect(page.getByTestId("tile-training")).toBeVisible();
});

test("abdomen: tres series con pesos editables y guardados por día sin cambiar la fuerza pendiente", async ({ page }) => {
  await openTraining(page);
  const pending = await page.locator("[data-today][data-workout]").getAttribute("data-workout");
  const restCard = page.getByTestId("rest-3");
  await expect(restCard).not.toContainText(/Cardio LISS|3 ejercicios de crunch/i);
  await restCard.click();
  await expect(page.locator('[data-testid^="weight-"]')).toHaveCount(9);
  await expect(page.getByTestId("reps-0-1")).toHaveValue("12");
  await expect(page.getByTestId("reps-1-1")).toHaveValue("15");
  await expect(page.getByTestId("reps-2-1")).toHaveValue("15");
  await page.getByTestId("weight-0-1").fill("12,5");
  await page.getByTestId("weight-0-2").fill("10");
  await page.getByTestId("weight-1-1").fill("0");
  await page.getByTestId("weight-2-3").fill("5");
  await page.getByTestId("reps-2-3").fill("13");
  await expect(page.getByTestId("rest-save-state")).toHaveText("Guardado");
  await page.reload();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("12,5");
  await expect(page.getByTestId("weight-0-2")).toHaveValue("10");
  await expect(page.getByTestId("weight-1-1")).toHaveValue("0");
  await expect(page.getByTestId("weight-2-3")).toHaveValue("5");
  await expect(page.getByTestId("reps-2-3")).toHaveValue("13");
  await page.getByTestId("rest-info-2").click();
  await expect(page.getByTestId("exercise-info")).toContainText("banco inclinado");
  await expect(page.getByTestId("exercise-info")).toContainText("saco de peso firme entre las piernas");
  await page.getByTestId("exercise-info").getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(page.getByTestId("exercise-info")).toHaveCount(0);
  await page.getByTestId("finish").click();
  await expect(page.locator("[data-today][data-workout]")).toHaveAttribute("data-workout", pending!);
  await page.getByTestId("rest-0").click();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("");
  await expect(page.getByTestId("weight-2-3")).toHaveValue("");
  await expect(page.getByTestId("previous-1-1")).toHaveText("0");
  await page.getByTestId("weight-1-1").fill("5");
  await expect(page.locator(".set-error")).toHaveCount(0);
  await expect(page.getByTestId("rest-save-state")).toHaveText("Guardado");
  await page.reload();
  await expect(page.getByTestId("weight-1-1")).toHaveValue("5");
});
