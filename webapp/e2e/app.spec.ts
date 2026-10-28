import { expect, test, type Page } from "@playwright/test";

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
  await expect(page.getByTestId("day-1")).toContainText("SUGERIDO");
  await page.getByTestId("day-1").click();

  await expect(page.getByTestId("rir-0-1")).toHaveCount(0);
  await page.getByTestId("weight-0-1").fill("80,5");
  await page.getByTestId("reps-0-1").fill("9");
  await expect(page.getByTestId("finish")).toHaveText("ACABADO");
  await page.getByTestId("finish").click();

  await expect(page.getByTestId("day-2")).toContainText("SUGERIDO");
  await page.getByTestId("day-1").click();
  await expect(page.getByTestId("prev-0-1")).toContainText("80,5×9");
  await expect(page.getByTestId("previous-0")).toContainText("Última vez");

  await page.reload();
  await expect(page.getByTestId("prev-0-1")).toContainText("80,5×9");
  await page.goto("./");
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
});

test("ACABADO sin series anotadas o con una a medias muestra el motivo", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-3").click();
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
  await page.getByTestId("switch-profile").click();
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-progress").click();
  await expect(page.getByTestId("metrics-empty")).toBeVisible();
});

test("el tema claro u oscuro se elige en Ajustes y se conserva", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.getByTestId("tile-progress")).toContainText("EVOLUCIÓN");
  await page.getByTestId("open-settings").click();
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

  const swipe = async (fromX: number, toX: number) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const box = (await page.getByTestId("diet-swipe").boundingBox())!;
    const y = box.y + 120;
    await page.mouse.move(fromX, y);
    await page.mouse.down();
    await page.mouse.move((fromX + toX) / 2, y);
    await page.mouse.move(toX, y);
    await page.mouse.up();
  };
  await swipe(320, 60);
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
  await swipe(320, 60);
  await expect(page.getByTestId("meal-merienda")).toHaveAttribute("aria-checked", "true");
  await swipe(60, 320);
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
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
