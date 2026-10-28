import { expect, test, type Page } from "@playwright/test";

/** Desliza horizontalmente sobre la pantalla, lejos de campos de texto. */
async function swipe(page: Page, direction: "left" | "right") {
  const [from, to] = direction === "left" ? [330, 50] : [50, 330];
  const y = 120;
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move((from + to) / 2, y);
  await page.mouse.move(to, y);
  await page.mouse.up();
}

// La semana depende de la fecha: las pruebas empiezan un lunes (26 octubre 2026).
const MONDAY = new Date(2026, 9, 26, 10);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(MONDAY);
});

async function chooseProfile(page: Page, id: "cristian" | "carlos") {
  await page.getByTestId(`profile-${id}`).click();
  await expect(page.getByTestId("profile-name")).toHaveText(id.toUpperCase());
}

test("primer inicio: selector de perfil y aviso de instalación", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByTestId("install-hint")).toBeVisible();
  await expect(page.getByTestId("profile-cristian")).toContainText("CRISTIAN");
  await expect(page.getByTestId("profile-carlos")).toContainText("CARLOS");
  await chooseProfile(page, "cristian");
  await expect(page.getByTestId("tile-training")).toContainText("Sugerido: Día 1 — PUSH");
});

test("registrar una sesión, ver pesos anteriores y conservar todo al recargar", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await expect(page.locator('[data-testid^="day-"]')).toHaveCount(4);
  await expect(page.locator('[data-testid^="rest-"]')).toHaveCount(3);
  await expect(page.getByTestId("rest-3")).toContainText("DESCANSO");
  await expect(page.getByTestId("rest-3")).toContainText("12.000 pasos");
  await expect(page.getByTestId("day-1")).toContainText("SUGERIDO");
  await page.getByTestId("day-1").click();

  await expect(page.getByTestId("rir-0-1")).toHaveCount(0);
  await page.getByTestId("weight-0-1").fill("80,5");
  await page.getByTestId("reps-0-1").fill("9");
  await expect(page.getByTestId("finish")).toHaveText("ACABADO");
  await page.getByTestId("finish").click();

  await expect(page.getByTestId("day-1")).toContainText("HECHO");
  await expect(page.getByTestId("day-2")).toContainText("SUGERIDO");
  await page.getByTestId("day-1").click();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("80,5");

  // Repetir PUSH desde «hacer otro hoy» muestra lo de la última vez.
  await page.goto("./#/training");
  await page.getByTestId("other-1").click();
  await expect(page.getByTestId("prev-0-1")).toContainText("80,5×9");
  await expect(page.getByTestId("previous-0")).toContainText("Última vez");

  await page.reload();
  await expect(page.getByTestId("prev-0-1")).toContainText("80,5×9");
  await page.goto("./");
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
});

test("EN CURSO solo con datos y la semana se reorganiza al entrenar otro día", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-4").click();
  await swipe(page, "right");
  await expect(page.getByTestId("day-4")).not.toContainText("EN CURSO");

  await page.getByTestId("day-4").click();
  await page.getByTestId("reps-0-1").fill("8");
  await swipe(page, "right");
  await expect(page.getByTestId("day-4")).toContainText("EN CURSO");

  // Lunes: se hace LEG en lugar de PUSH y el resto de la semana sigue desde ahí.
  await page.getByTestId("day-4").click();
  await page.getByTestId("weight-0-1").fill("100");
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("day-1")).toContainText("LEG");
  await expect(page.getByTestId("day-1")).toContainText("HECHO");
  await expect(page.getByTestId("day-2")).toContainText("TORSO");
  await expect(page.getByTestId("day-2")).toContainText("SUGERIDO");
  await expect(page.getByTestId("rest-3")).toBeVisible();
  await expect(page.getByTestId("day-5")).toContainText("PUSH");
});

test("ACABADO sin series anotadas o con una a medias muestra el motivo", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-4").click();
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("finish-error")).toContainText("al menos una serie");
  await page.getByTestId("weight-0-1").fill("40");
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("finish-error")).toContainText("le falta peso o repeticiones");
});

test("peso y grasa por perfil, sin mezclar datos", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.getByTestId("tile-progress").click();
  await page.getByTestId("today-weight").fill("91,4");
  await page.getByTestId("today-fat").fill("17");
  await page.getByTestId("save-today").click();
  await expect(page.getByTestId("latest-weight")).toContainText("91,4");
  await expect(page.getByTestId("latest-weight")).toContainText("focas");

  await page.goto("./");
  await swipe(page, "right");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-progress").click();
  await expect(page.getByTestId("metrics-empty")).toBeVisible();
});

test("el tema claro u oscuro se elige en Ajustes y se conserva", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.getByTestId("tile-progress")).toContainText("EVOLUCIÓN");
  await swipe(page, "left");
  await expect(page.getByTestId("settings-switch-profile")).toHaveCount(0);
  await page.getByTestId("theme-dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect.poll(background).toBe("rgb(0, 0, 0)");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("theme-light").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(background).toBe("rgb(255, 255, 255)");
});

test("la dieta muestra las cuatro comidas con sus cantidades", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-diet").click();
  await expect(page.getByText("2 huevos + Claras · 100 g")).toBeVisible();
  await page.getByTestId("meal-cena").click();
  await expect(page.getByText("Patata o boniato · 300 g")).toBeVisible();
  await expect(page.getByText("Ñoquis · 150 g")).toHaveCount(0);
});

test("en COMIDA la barra de comidas queda fija y deslizar cambia de comida", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-diet").click();
  const desayuno = page.getByTestId("meal-desayuno");
  await expect(desayuno).toHaveAttribute("aria-checked", "true");

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await expect(desayuno).toBeInViewport();

  // Se desliza sobre el contenido, por debajo de la barra fija de comidas.
  const swipeMeal = async (fromX: number, toX: number) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = (await page.getByTestId("diet-swipe").boundingBox())!;
    const y = box.y + 120;
    await page.mouse.move(fromX, y);
    await page.mouse.down();
    await page.mouse.move((fromX + toX) / 2, y);
    await page.mouse.move(toX, y);
    await page.mouse.up();
  };
  await swipeMeal(320, 60);
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
  await swipeMeal(320, 60);
  await expect(page.getByTestId("meal-merienda")).toHaveAttribute("aria-checked", "true");
  await swipeMeal(60, 320);
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
  await swipeMeal(60, 320);
  await expect(desayuno).toHaveAttribute("aria-checked", "true");
  // Desde DESAYUNO, deslizar a la derecha vuelve al inicio.
  await swipeMeal(60, 320);
  await expect(page.getByTestId("tile-diet")).toBeVisible();
});

test("sin cabecera: se navega deslizando", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.locator(".topbar")).toHaveCount(0);

  await swipe(page, "left");
  await expect(page.getByTestId("theme-system")).toBeVisible();
  await swipe(page, "right");
  await expect(page.getByTestId("tile-training")).toBeVisible();

  await page.getByTestId("tile-training").click();
  await expect(page.getByTestId("day-1")).toBeVisible();
  await swipe(page, "right");
  await expect(page.getByTestId("tile-training")).toBeVisible();

  await swipe(page, "right");
  await expect(page.getByTestId("profile-cristian")).toBeVisible();
});

test("funciona sin conexión después de la primera visita", async ({ page, context }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.state;
  });
  await page.reload();
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
  await page.getByTestId("tile-training").click();
  await expect(page.getByTestId("day-1")).toBeVisible();
  await context.setOffline(false);
});
