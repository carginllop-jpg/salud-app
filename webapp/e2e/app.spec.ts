import { expect, test, type Page } from "@playwright/test";

/** Desliza horizontalmente sobre la pantalla, lejos de campos de texto. */
/** "edge" desliza a la derecha empezando en el borde izquierdo de la pantalla. */
async function swipe(page: Page, direction: "left" | "right" | "edge") {
  const [from, to] = direction === "left" ? [330, 50] : direction === "right" ? [50, 330] : [4, 300];
  const y = 120;
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move((from + to) / 2, y);
  await page.mouse.move(to, y);
  await page.mouse.up();
}

// La semana depende de la fecha: las pruebas empiezan un lunes (26 octubre 2026).
const MONDAY = new Date(2026, 9, 26, 10);

test.beforeEach(async ({ page, context }, testInfo) => {
  // El service worker puede evitar la interceptación de rutas en la web publicada.
  // Las pruebas de gráficos y calendario aíslan fetch antes de que arranque la sincronización.
  if (testInfo.title.includes("focas") || testInfo.title.includes("descansos y adelantar") || testInfo.title.includes("pesajes") || testInfo.title.includes("peso y grasa")) {
    await context.addInitScript(() => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (new URL(url, location.href).hostname === "health-tracker-sync.health-tracker-sync.workers.dev") {
          return Promise.reject(new TypeError("Nube desactivada en la prueba"));
        }
        return originalFetch(input, init);
      };
    });
  }

  await page.clock.setFixedTime(MONDAY);
  // La copia en la nube se conecta sola al abrir: en las pruebas, el servicio real queda bloqueado
  // en todo el contexto (también para páginas nuevas y el service worker).
  await context.route("https://health-tracker-sync.health-tracker-sync.workers.dev/**", (route) => route.abort());
});

/** El centro del elemento queda cerca del centro de la pantalla. */
async function expectNearMiddle(page: Page, testId: string) {
  await expect
    .poll(async () => {
      const box = await page.getByTestId(testId).boundingBox();
      const height = page.viewportSize()!.height;
      return box ? Math.abs(box.y + box.height / 2 - height / 2) / height : 1;
    })
    .toBeLessThan(0.2);
}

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
  await expect(page.getByTestId("tile-training")).toContainText("Hoy: Día 1 — PUSH");
});

test("registrar una sesión, ver pesos anteriores y conservar todo al recargar", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await expect(page.locator('[data-testid^="day-"]')).toHaveCount(4);
  await expect(page.locator('[data-testid^="rest-"]')).toHaveCount(3);
  await expect(page.getByTestId("rest-3")).toContainText("DESCANSO");
  await expect(page.getByTestId("rest-3")).toContainText("10.000 pasos");
  await expect(page.getByTestId("day-1")).toContainText("HOY");
  await expect(page.getByTestId("day-1")).toContainText("PUSH");
  await expectNearMiddle(page, "day-1");
  await page.getByTestId("day-1").click();

  await expect(page.getByTestId("rir-0-1")).toHaveCount(0);
  await page.getByTestId("weight-0-1").fill("80,5");
  await page.getByTestId("reps-0-1").fill("9");
  await expect(page.getByTestId("finish")).toHaveText("ACABADO");
  await page.getByTestId("finish").click();

  await expect(page.getByTestId("day-1")).toContainText("HECHO");
  await expect(page.getByTestId("day-2")).toContainText("PULL");
  await page.getByTestId("day-1").click();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("80,5");

  await page.goto("./");
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
});

test("EN CURSO solo con datos, pasa a HOY y la semana se reorganiza", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-4").click();
  await swipe(page, "right");
  await expect(page.getByTestId("day-1")).toContainText("PUSH");
  await expect(page.locator("text=EN CURSO")).toHaveCount(0);

  // Lunes: se empieza PIERNA (previsto el jueves) en lugar de PUSH; pasa a hoy y el resto sigue desde ahí.
  await page.getByTestId("day-4").click();
  await page.getByTestId("reps-0-1").fill("8");
  await swipe(page, "right");
  await expect(page.getByTestId("day-1")).toContainText("PIERNA");
  await expect(page.getByTestId("day-1")).toContainText("EN CURSO");
  await expect(page.getByTestId("day-2")).toContainText("TORSO");
  await expect(page.getByTestId("rest-3")).toBeVisible();
  await expect(page.getByTestId("rest-4")).toBeVisible();
  await expect(page.getByTestId("day-5")).toContainText("PUSH");

  await page.getByTestId("day-1").click();
  await page.getByTestId("weight-0-1").fill("100");
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("day-1")).toContainText("PIERNA");
  await expect(page.getByTestId("day-1")).toContainText("HECHO");
  await expect(page.getByTestId("day-2")).toContainText("TORSO");
  await expect(page.getByTestId("tile-training")).toHaveCount(0);
});

for (const profile of ["carlos", "cristian"] as const) {
  test(`${profile}: respeta los descansos y adelantar PUSH desplaza el calendario`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 9, 28, 10));
    await page.goto("./");
    await chooseProfile(page, profile);
    await page.getByTestId("tile-training").click();
    for (const [date, workout] of [[28, 3], [29, 4]] as const) {
      await page.clock.setFixedTime(new Date(2026, 9, date, 10));
      await page.reload();
      await page.locator(`[data-workout="${workout}"]`).click();
      await page.getByTestId("weight-0-1").fill("40");
      await page.getByTestId("finish").click();
    }
    const titles = page.locator(".stack > .card-button .tile-title, .stack > .card-button .rest-title");
    await page.clock.setFixedTime(new Date(2026, 9, 30, 10));
    await page.reload();
    await expect(titles).toHaveText(["PIERNA", "TORSO", "DESCANSO", "DESCANSO", "PUSH", "PULL", "DESCANSO"]);
    await expect(page.locator("[data-today]")).toContainText("DESCANSO");

    await page.clock.setFixedTime(new Date(2026, 9, 31, 10));
    await page.reload();
    await expect(page.locator("[data-today]")).toContainText("DESCANSO");
    await page.locator('[data-workout="1"]').click();
    await page.getByTestId("weight-0-1").fill("40");
    await swipe(page, "right");
    await expect(page.locator("[data-today]")).toContainText("EN CURSO");
    await expect(titles).toHaveText(["TORSO", "DESCANSO", "PUSH", "PULL", "DESCANSO", "PIERNA", "TORSO"]);
    await page.reload();
    await expect(titles).toHaveText(["TORSO", "DESCANSO", "PUSH", "PULL", "DESCANSO", "PIERNA", "TORSO"]);
    await page.locator("[data-today]").click();
    await page.getByTestId("finish").click();
    await expect(page.locator("[data-today]")).toContainText("HECHO");
    await page.clock.setFixedTime(new Date(2026, 10, 1, 10));
    await page.reload();
    await expect(titles).toHaveText(["DESCANSO", "PUSH", "PULL", "DESCANSO", "PIERNA", "TORSO", "DESCANSO"]);
  });
}

test("sesión: reps por defecto, peso anterior, porcentaje y acabados al final", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  // Repeticiones: el máximo de la serie (S1 7–9 → 9); al poner el peso la serie queda anotada.
  await expect(page.getByTestId("reps-0-1")).toHaveValue("9");
  await expect(page.getByTestId("session-percent")).toHaveText("0 %");
  for (const set of [1, 2, 3]) await page.getByTestId(`weight-0-${set}`).fill("80");
  await page.getByTestId("session-percent").click();
  await expect(page.getByTestId("session-percent")).not.toHaveText("0 %");
  // El ejercicio acabado se va al final.
  await expect(page.locator('[data-testid^="card-"]').last()).toHaveAttribute("data-testid", "card-0");
  await page.getByTestId("finish").click();

  // Desde el historial, la sesión se corrige; el peso anterior se puede pulsar para usarlo hoy.
  await page.clock.setFixedTime(new Date(2026, 9, 26, 12));
  await page.getByTestId("open-history").click();
  await page.locator(".list-main").first().click();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("80");
  await page.getByTestId("weight-0-1").fill("85");
  await expect(page.getByTestId("weight-0-1")).toHaveValue("85");
});

test("peso anterior pulsable y sin tope de subida", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("weight-0-1").fill("80");
  await page.getByTestId("finish").click();
  // Otro día toca PUSH de nuevo: el peso anterior sale como referencia.
  await page.clock.setFixedTime(new Date(2026, 10, 2, 10));
  await page.goto("./#/training");
  await page.locator('[data-workout="1"]').last().click();
  await expect(page.getByTestId("previous-0-1")).toHaveText("80");
  await page.getByTestId("previous-0-1").click();
  await expect(page.getByTestId("weight-0-1")).toHaveValue("80");
  await expect(page.getByTestId("previous-0-1")).toHaveClass(/previous-used/);
  await page.getByTestId("weight-0-1").fill("120");
  await expect(page.locator(".set-error")).toHaveCount(0);
});

test("volver atrás desde la «i» cierra la hoja y deja en el entrenamiento", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("info-0").click();
  await expect(page.getByTestId("exercise-info")).toBeVisible();
  await swipe(page, "right");
  await expect(page.getByTestId("exercise-info")).toHaveCount(0);
  await expect(page.getByTestId("weight-0-1")).toBeVisible();
  // El gesto de volver del sistema (desde el borde, en iOS) también cierra solo la hoja.
  await page.getByTestId("info-0").click();
  await expect(page.getByTestId("exercise-info")).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByTestId("exercise-info")).toHaveCount(0);
  await expect(page.getByTestId("weight-0-1")).toBeVisible();
  await expect(page).toHaveURL(/#\/workout\//);
});

test("ACABADO sin series anotadas o con una a medias muestra el motivo", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-4").click();
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("finish-error")).toContainText("al menos una serie");
  await page.getByTestId("weight-0-1").fill("40");
  await page.getByTestId("reps-0-1").fill("");
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("finish-error")).toContainText("le falta peso o repeticiones");
});

test("peso y grasa por perfil, sin mezclar datos", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.getByTestId("metric-reminder")).toBeVisible();
  await page.getByTestId("tile-progress").click();
  await page.getByTestId("today-weight").fill("95");
  await page.getByTestId("save-today").click();
  await expect(page.getByText("entre 70 y 90 kg")).toBeVisible();
  await page.getByTestId("today-weight").fill("88,4");
  await page.getByTestId("today-fat").fill("17");
  await page.getByTestId("save-today").click();
  await expect(page.getByTestId("save-today")).toHaveText("Guardado ✓");
  // Los campos se vacían y el último pesaje se ve junto a «HOY».
  await expect(page.getByTestId("today-weight")).toHaveValue("");
  await expect(page.getByTestId("today-fat")).toHaveValue("");
  await expect(page.getByTestId("today-metric")).toHaveText("88,4 kg17 %");
  await expect(page.getByTestId("weekly-metric-2026-10-26")).toContainText("88,4 kg");
  await expect(page.getByTestId("weekly-metric-2026-10-26")).toContainText("1 pesaje");
  await expect(page.getByTestId("save-today")).toHaveClass(/button-saved/);
  await expect(page.getByTestId("save-today")).toHaveText("Guardar pesaje", { timeout: 6_000 });
  await expect(page.getByTestId("metric-2026-10-26")).toContainText("88,4");
  await expect(page.getByTestId("metric-2026-10-26")).toContainText("26 oct 2026");
  // Una medición se corrige, pero no se puede borrar.
  await page.getByTestId("metric-2026-10-26").click();
  await expect(page.getByRole("dialog")).toContainText(/26 oct 2026/i);
  await expect(page.getByRole("button", { name: "Borrar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.locator(".body-chart")).toContainText("44");

  await page.goto("./");
  await expect(page.getByTestId("metric-reminder")).toHaveCount(0);
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings-switch-profile").click();
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-progress").click();
  await expect(page.getByTestId("metrics-empty")).toBeVisible();
});

for (const profile of ["carlos", "cristian"] as const) {
  test(`${profile}: conserva todos los pesajes y muestra las medias semanales`, async ({ page }) => {
    await page.goto("./");
    await chooseProfile(page, profile);
    await page.getByTestId("tile-progress").click();
    for (const [day, weight] of [[26, "74"], [28, "74,4"], [30, "74,2"], [31, "73,8"]] as const) {
      await page.clock.setFixedTime(new Date(2026, 9, day, 10));
      await page.reload();
      await page.getByTestId("today-weight").fill(weight);
      await page.getByTestId("save-today").click();
      await expect(page.getByTestId(`metric-2026-10-${day}`)).toHaveCount(1);
    }
    const week = page.getByTestId("weekly-metric-2026-10-26");
    await expect(week).toContainText("74,1 kg");
    await expect(week).toContainText("4 pesajes");
    // Otro pesaje del sábado se añade; no sustituye al anterior.
    await page.getByTestId("today-weight").fill("74,3");
    await page.getByTestId("save-today").click();
    await expect(page.getByTestId("metric-2026-10-31")).toHaveCount(2);
    await expect(week).toContainText("74,14 kg");
    await expect(week).toContainText("5 pesajes");
    await page.reload();
    await expect(week).toContainText("74,14 kg");
    // Corregir el lunes modifica solo ese registro y recalcula la media.
    await page.getByTestId("metric-2026-10-26").click();
    const editor = page.getByRole("dialog");
    await editor.locator("input").first().fill("74,5");
    await editor.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(week).toContainText("74,24 kg");
    await expect(week).toContainText("5 pesajes");
    await page.clock.setFixedTime(new Date(2026, 10, 2, 10));
    await page.reload();
    await page.getByTestId("today-weight").fill("74");
    await page.getByTestId("save-today").click();
    await expect(page.getByTestId("weekly-metric-2026-11-02")).toContainText("74 kg");
    await expect(page.getByTestId("weekly-metric-2026-11-02")).toContainText("1 pesaje");
    await expect(week).toContainText("74,24 kg");
    await expect(page.locator('[data-testid^="metric-20"]')).toHaveCount(6);
    await expect(page.getByRole("img", { name: /^Peso y grasa corporal/ })).toHaveAttribute("aria-label", /2 medias semanales/);
    // A mediodía se bloquean nuevas entradas, pero se puede corregir el historial.
    await page.clock.setFixedTime(new Date(2026, 10, 2, 12));
    await page.reload();
    await expect(page.getByTestId("today-weight")).toBeDisabled();
    await expect(page.getByTestId("save-today")).toBeDisabled();
    await expect(page.getByTestId("save-today")).toHaveText("Disponible de 07:00 a 12:00");
    await page.getByTestId("metric-2026-11-02").click();
    await page.getByRole("dialog").locator("input").first().fill("74,2");
    await page.getByRole("dialog").getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("weekly-metric-2026-11-02")).toContainText("74,2 kg");
    await expect(page.locator('[data-testid^="metric-20"]')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test("el tema claro u oscuro se elige en Ajustes y se conserva", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.getByTestId("tile-progress")).toContainText("EVOLUCIÓN");
  await page.getByTestId("open-settings").click();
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
  await expect(page.getByText("Patata o boniato · 500 g")).toBeVisible();
  await expect(page.getByText("Ñoquis · 250 g")).toBeVisible();
});

test("mantener pulsada una comida la salta hoy y reparte sus calorías", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.getByTestId("tile-diet").click();
  const comida = page.getByTestId("meal-comida");
  const hold = async (testId: string) => {
    const box = (await page.getByTestId(testId).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.clock.runFor(600);
    await page.mouse.up();
  };
  await expect(page.getByText("Avena · 80 g")).toBeVisible();
  await hold("meal-comida");
  // Se marca en rojo sin cambiar de comida, y la que se está viendo ya sale recalculada.
  await expect(comida).toHaveCSS("background-color", "rgb(215, 20, 26)");
  await expect(comida).toHaveAccessibleName("COMIDA, saltada hoy");
  await expect(page.getByTestId("meal-desayuno")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("skipped-note")).toContainText("sin COMIDA");
  await expect(page.getByText("Avena · 80 g")).toHaveCount(0);

  // Un toque normal sigue eligiendo comida; la saltada conserva sus cantidades.
  await comida.click();
  await expect(comida).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Arroz o pasta · 125 g")).toBeVisible();

  // Se conserva al recargar, pero al día siguiente el plan vuelve a ser el normal.
  await page.reload();
  await expect(comida).toHaveClass(/chip-marked/);
  // Mantener pulsada otra cambia cuál se salta; repetir en la misma la recupera.
  await hold("meal-cena");
  await expect(comida).not.toHaveClass(/chip-marked/);
  await expect(page.getByTestId("meal-cena")).toHaveClass(/chip-marked/);
  await hold("meal-cena");
  await expect(page.locator(".chip-marked")).toHaveCount(0);
  await expect(page.getByTestId("skipped-note")).toHaveCount(0);

  await hold("meal-comida");
  await page.clock.setFixedTime(new Date(2026, 9, 27, 10));
  await page.reload();
  await expect(comida).toBeVisible();
  await expect(page.locator(".chip-marked")).toHaveCount(0);

  // A las 17:00 solo quedan merienda y cena, y el reparto no cambia aunque pase el tiempo.
  await page.clock.setFixedTime(new Date(2026, 9, 27, 17));
  await page.reload();
  await hold("meal-comida");
  await comida.click();
  await expect(page.getByTestId("skipped-note")).toContainText("van a MERIENDA y CENA");
  await page.getByTestId("meal-desayuno").click();
  await expect(page.getByText("Avena · 80 g")).toBeVisible();
  await expect(page.getByTestId("skipped-note")).toHaveCount(0);
  await page.getByTestId("meal-cena").click();
  const rice = await page.getByText(/^Arroz o pasta/).textContent();
  expect(rice).not.toContain("125 g");
  await page.clock.setFixedTime(new Date(2026, 9, 27, 21));
  await page.reload();
  await expect(page.getByText(/^Arroz o pasta/)).toHaveText(rice!);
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
  // Desde DESAYUNO, deslizar a la derecha desde el medio lleva a la CENA (solo el borde vuelve al inicio).
  await swipeMeal(60, 320);
  await expect(page.getByTestId("meal-cena")).toHaveAttribute("aria-checked", "true");
});

test("inicio: deslizar a la izquierda lleva a ENTRENE, a la derecha a COMIDA; Ajustes con el engranaje", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await expect(page.locator(".topbar")).toHaveCount(0);

  await swipe(page, "left");
  await expect(page.getByTestId("day-1")).toBeVisible();
  await swipe(page, "right");
  await expect(page.getByTestId("tile-training")).toBeVisible();

  await swipe(page, "right");
  await expect(page.getByTestId("meal-desayuno")).toBeVisible();
  await swipe(page, "edge");
  await expect(page.getByTestId("tile-training")).toBeVisible();

  await page.getByTestId("open-settings").click();
  await expect(page.getByTestId("theme-system")).toBeVisible();
  // Cambiar de perfil: botón al final de Ajustes.
  await page.getByTestId("settings-switch-profile").click();
  await expect(page.getByTestId("profile-cristian")).toBeVisible();
  await page.getByTestId("profile-cristian").click();
  await expect(page.getByTestId("profile-name")).toHaveText("CRISTIAN");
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

test("COMIDA se abre en la comida que toca según la hora", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 26, 17, 30));
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await expect(page.getByTestId("tile-diet")).toContainText("Ahora: Merienda");
  await page.getByTestId("tile-diet").click();
  await expect(page.getByTestId("meal-merienda")).toHaveAttribute("aria-checked", "true");
});

test("deslizar atrás vuelve a la pantalla anterior al momento", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("weight-0-1").fill("80");
  await page.getByTestId("reps-0-1").fill("8");
  await page.getByTestId("finish").click();
  // ACABADO vuelve a ENTRENE; deslizar de nuevo atrás va a inicio, no se queda en ENTRENE.
  await expect(page.getByTestId("day-1")).toContainText("HECHO");
  await swipe(page, "right");
  await expect(page.getByTestId("tile-training")).toBeVisible();

  // Desde Historial, una sesión vuelve a Historial.
  await page.getByTestId("tile-training").click();
  await page.getByTestId("open-history").click();
  await expect(page).toHaveURL(/#\/history/);
  await swipe(page, "right");
  await expect(page.getByTestId("day-1")).toBeVisible();
});

test.describe("nube", () => {
  // Con service worker activo, las rutas simuladas de Playwright no ven las peticiones.
  test.use({ serviceWorkers: "block" });

  test("Ajustes → Nube: se activa sola al abrir, sube los datos y solo muestra el estado", async ({ page }) => {
    // Servicio simulado: no se toca la nube real en las pruebas.
    const pushed: unknown[] = [];
    await page.route("https://health-tracker-sync.health-tracker-sync.workers.dev/**", async (route) => {
      const url = new URL(route.request().url());
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST" } });
      if (url.pathname === "/v1/groups") return json({ groupId: "g", deviceId: "d", token: "T".repeat(43) }, 201);
      if (url.pathname === "/v1/sync/pull") return json({ changes: [], nextCursor: 0, hasMore: false });
      const body = route.request().postDataJSON() as { mutations: unknown[] };
      pushed.push(...body.mutations);
      return json({ results: body.mutations.map((_, index) => ({ status: "applied", revision: 1, cursor: index + 1 })) });
    });
    await page.goto("./");
    await chooseProfile(page, "carlos");
    await page.getByTestId("tile-progress").click();
    await page.getByTestId("today-weight").fill("85");
    await page.getByTestId("save-today").click();
    await page.goto("./#/settings");
    await expect(page.getByTestId("cloud-status")).toHaveText(/^Sincronizado \d+ oct, \d\d:\d\d$/);
    await expect(page.getByTestId("cloud-sync")).toHaveCount(0);
    await expect.poll(() => pushed.length).toBeGreaterThan(0);
  });
});

test("Ajustes: el color elegido se aplica a los detalles y se recuerda", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.goto("./#/settings");
  await page.getByTestId("accent-azul").click();
  await expect(page.getByTestId("accent-azul")).toHaveAttribute("aria-checked", "true");
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent-light").trim());
  await expect.poll(accent).toBe("#1c64f2");
  await page.reload();
  await expect.poll(accent).toBe("#1c64f2");
});

test("frutas: sandía y melón solo en verano, postre en una columna", async ({ page }) => {
  // Octubre (reloj de las pruebas): sin sandía ni melón.
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.goto("./#/diet");
  const fruit = page.getByTestId("group-fruitVegetable");
  await expect(fruit).toContainText("Kiwi · 75 g1 pieza");
  await expect(fruit).toContainText("Plátano · 55 g½ pieza");
  await expect(fruit).not.toContainText("Sandía");
  // El postre solo aparece en la cena.
  await expect(page.getByTestId("dessert")).toHaveCount(0);
  await page.getByTestId("meal-comida").click();
  await expect(page.getByTestId("dessert")).toHaveCount(0);
  await page.getByTestId("meal-cena").click();
  const dessert = page.getByTestId("dessert");
  await expect(dessert).toContainText("Kiwi · 40 g½ pieza");
  await expect(dessert).not.toContainText("Sandía");
  await expect(dessert).not.toContainText("Postre");
  await expect(dessert.locator(".or")).toHaveText(["+", "o", "o", "o", "+"]);

  // Julio: aparecen en desayuno y en el postre.
  await page.clock.setFixedTime(new Date(2026, 6, 15, 10));
  await page.reload();
  await expect(page.getByTestId("group-fruitVegetable")).toContainText("Sandía o melón · 130 g");
  await page.getByTestId("meal-cena").click();
  await expect(page.getByTestId("dessert")).toContainText("Sandía o melón · 70 g");
});

test("COMIDA: arrastrar cambia de comida y desde el borde vuelve al menú", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-diet").click();
  await expect(page.getByTestId("meal-desayuno")).toHaveAttribute("aria-checked", "true");
  await swipe(page, "left");
  await swipe(page, "left");
  await expect(page.getByTestId("meal-merienda")).toHaveAttribute("aria-checked", "true");
  await swipe(page, "right");
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
  // Después de la cena, seguir deslizando a la izquierda vuelve al desayuno.
  await page.getByTestId("meal-cena").click();
  await swipe(page, "left");
  await expect(page.getByTestId("meal-desayuno")).toHaveAttribute("aria-checked", "true");
  // Desde el desayuno, deslizar a la derecha desde el medio lleva a la cena; solo el borde vuelve al menú.
  await swipe(page, "right");
  await expect(page.getByTestId("meal-cena")).toHaveAttribute("aria-checked", "true");
  // Desde el borde, en cualquier comida, se vuelve al menú principal.
  await swipe(page, "edge");
  await expect(page.getByTestId("tile-diet")).toBeVisible();
});

test("inicio: la gráfica semanal en focas en barras solo aparece al cumplir un mes (4 semanas con entrenos)", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  // Un entreno el lunes de cada semana: 5, 12, 19 y 26 de octubre.
  for (const [index, day] of [5, 12, 19, 26].entries()) {
    await page.clock.setFixedTime(new Date(2026, 9, day, 10));
    await page.goto("./#/training");
    await page.getByTestId("day-1").click();
    await page.getByTestId("weight-0-1").fill("50");
    await page.getByTestId("reps-0-1").fill("10");
    await page.getByTestId("finish").click();
  await page.goto("./");
  await expect(page.getByTestId("profile-name")).toHaveText("CARLOS");
    if (index < 3) await expect(page.getByTestId("weekly-seals")).toHaveCount(0);
  }
  await expect(page.getByTestId("weekly-seals")).toBeVisible();
  await expect(page.getByTestId("weekly-seals-value")).toContainText("focas");
  await expect(page.getByTestId("weekly-seals").locator('[data-testid="bar-volume-value"][data-value="5"]')).toHaveCount(4);
  // Barras con su número de semana del año (la 44 es la del 26 de octubre de 2026) y sin emoji.
  await expect(page.getByTestId("weekly-seals").locator(".weekly-bar")).toHaveCount(4);
  await expect(page.getByTestId("weekly-seals").locator("svg")).toContainText("44");
});

test("COMIDA: al cambiar de comida arrastrando, la pantalla vuelve a su sitio", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-diet").click();
  await expect(page.getByTestId("meal-desayuno")).toHaveAttribute("aria-checked", "true");
  // Gesto táctil real: el contenido sigue al dedo, cambia la comida (el elemento tocado
  // desaparece) y el «touchend» llega a ese elemento ya retirado de la página.
  const transform = await page.evaluate(async () => {
    // Espera a que la pantalla registre sus gestos (un dedo real nunca es tan rápido).
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50)));
    const target = document.querySelector(".food-row")!;
    // El WebKit de las pruebas no permite construir Touch: se imita con las mismas propiedades.
    const fire = (type: string, x: number, on: Element) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const touches = type === "touchend" ? [] : [{ clientX: x, clientY: 300 }];
      Object.defineProperty(event, "touches", { value: touches });
      on.dispatchEvent(event);
    };
    const pointer = (type: string, x: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 300, pointerType: "touch" }));
    // Orden de iOS: pointer antes que touch; al levantar el dedo se cambia de comida y se redibuja
    // antes de que llegue el «touchend».
    pointer("pointerdown", 300);
    fire("touchstart", 300, target);
    fire("touchmove", 200, target);
    fire("touchmove", 100, target);
    const moved = (document.querySelector("main") as HTMLElement).style.transform;
    pointer("pointerup", 100);
    await new Promise((resolve) => setTimeout(resolve, 50));
    fire("touchend", 100, target);
    return { moved, after: (document.querySelector("main") as HTMLElement).style.transform, attached: target.isConnected };
  });
  expect(transform.moved).toContain("translateX");
  expect(transform.attached).toBe(false);
  expect(transform.after).toBe("");
  await expect(page.getByTestId("meal-comida")).toHaveAttribute("aria-checked", "true");
});

test("volumen y récords en focas: cifras visibles y equivalencia compartida con el historial", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "carlos");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("weight-0-1").fill("50");
  await page.getByTestId("reps-0-1").fill("10");
  await page.getByTestId("weight-0-2").fill("40");
  await page.getByTestId("reps-0-2").fill("10");
  await page.getByTestId("finish").click();
  await page.goto("./#/progress");
  const session = page.getByRole("img", { name: /^Volumen por sesión, en focas/ });
  const group = page.getByRole("img", { name: /^Volumen semanal del grupo muscular, en focas/ });
  await expect(session.getByTestId("bar-volume-value")).toHaveText("9");
  await expect(group.getByTestId("bar-volume-value")).toHaveText("9");
  await expect(session).toContainText("FOCAS");
  await expect(page.locator(".stats")).toContainText("focas");
  await expect(page.locator(".stats")).not.toContainText("kg");
  await page.goto("./#/history");
  await expect(page.locator(".list-row")).toContainText("volumen 9 focas");
  await page.goto("./#/settings");
  await expect(page.getByTestId("seal-input")).toHaveValue("100");
  await expect(page.locator("main")).not.toContainText(/elefante/i);
  await page.getByTestId("seal-input").fill("200");
  await page.getByTestId("seal-save").click();
  await page.goto("./#/progress");
  await expect(session.getByTestId("bar-volume-value")).toHaveText("4,5");
  await expect(group.getByTestId("bar-volume-value")).toHaveText("4,5");
  await page.goto("./#/history");
  await expect(page.locator(".list-row")).toContainText("volumen 4,5 focas");
});

test("descanso: 1,5 o 3 min, visible en toda la app, se para y parpadea al acabar", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  // Tocar cualquier punto de la barra la para y vuelven los dos botones.
  await page.getByTestId("rest-timer-180").click();
  await expect(page.getByTestId("rest-timer-buttons")).toHaveCount(0);
  await expect(page.getByTestId("rest-timer-time")).toHaveText("3:00");
  const bar = (await page.getByTestId("rest-timer").boundingBox())!;
  await page.mouse.click(bar.x + 10, bar.y + bar.height / 2);
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
  await expect(page.getByTestId("rest-timer-buttons")).toBeVisible();

  await page.getByTestId("rest-timer-90").click();
  await expect(page.getByTestId("rest-timer-time")).toHaveText("1:30");
  // Fuera del entrenamiento sigue a la vista; los botones solo están dentro.
  await page.goto("./#/");
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  await expect(page.getByTestId("rest-timer-buttons")).toHaveCount(0);
  await page.clock.setFixedTime(new Date(MONDAY.getTime() + 60_000));
  await expect(page.getByTestId("rest-timer-time")).toHaveText("0:30");
  // La barra se ha vaciado 2/3 por la izquierda.
  await expect(page.getByTestId("rest-timer-fill")).toHaveAttribute("style", /inset\(0(px)? 0(px)? 0(px)? 66\.6/);
  // Al acabar parpadean los bordes hasta tocar la pantalla.
  await page.clock.setFixedTime(new Date(MONDAY.getTime() + 91_000));
  await expect(page.getByTestId("rest-timer-alarm")).toBeVisible();
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
  // Sin texto: solo la foca enfadada con el látigo.
  await expect(page.locator(".rest-timer-flash")).toBeAttached();
  await expect(page.getByTestId("rest-timer-alarm")).toHaveText("");
  await page.getByTestId("rest-timer-alarm").click();
  await expect(page.getByTestId("rest-timer-alarm")).toHaveCount(0);
  await expect(page.getByTestId("profile-name")).toBeVisible();

  // Sin tocar, el parpadeo se apaga solo a los 10 s.
  await page.goto("./#/training");
  await page.getByTestId("day-1").click();
  await page.getByTestId("rest-timer-90").click();
  await page.clock.setFixedTime(new Date(MONDAY.getTime() + 185_000));
  await expect(page.getByTestId("rest-timer-alarm")).toBeVisible();
  await page.clock.setFixedTime(new Date(MONDAY.getTime() + 196_000));
  await expect(page.getByTestId("rest-timer-alarm")).toHaveCount(0);
  await expect(page.getByTestId("rest-timer-buttons")).toBeVisible();
});

test("sesión: OK tras el peso pasa a la serie siguiente y las rest-pause traen 15 reps", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("weight-0-1").fill("80");
  await page.getByTestId("weight-0-1").press("Enter");
  await expect(page.getByTestId("weight-0-2")).toBeFocused();
  // Sin repeticiones en la serie, primero va a ellas.
  await page.getByTestId("reps-0-2").fill("");
  await page.getByTestId("weight-0-2").fill("80");
  await page.getByTestId("weight-0-2").press("Enter");
  await expect(page.getByTestId("reps-0-2")).toBeFocused();
  await page.getByTestId("reps-0-2").fill("8");
  await page.getByTestId("reps-0-2").press("Enter");
  await expect(page.getByTestId("weight-0-3")).toBeFocused();

  // Las series rest-pause no tienen objetivo de repeticiones: vienen con 15.
  const restPauseRows = page.locator(".set-row").filter({ has: page.locator(".set-label .accent", { hasText: "R-P" }) });
  expect(await restPauseRows.count()).toBeGreaterThan(0);
  for (const reps of await restPauseRows.locator('input[data-field="reps"]').all()) await expect(reps).toHaveValue("15");
});

test("tras cerrar la «i», el gesto de avanzar no deja una pantalla repetida al volver; cambiar de pantalla no añade historial", async ({ page }) => {
  await page.goto("./");
  await chooseProfile(page, "cristian");
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  await page.getByTestId("info-0").click();
  await expect(page.getByTestId("exercise-info")).toBeVisible();
  await page.getByTestId("exercise-info").getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(page.getByTestId("exercise-info")).toHaveCount(0);
  // Avanzar (desde el borde derecho en iOS) lleva a la entrada de la hoja ya cerrada: se salta sola.
  await page.evaluate(() => history.forward());
  await expect.poll(() => page.evaluate(() => (history.state as { sheet?: boolean } | null)?.sheet === true)).toBe(false);
  await page.waitForTimeout(300);
  await expect(page.getByTestId("exercise-info")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/workout\//);
  // Una sola vez atrás vuelve a ENTRENE.
  await swipe(page, "right");
  await expect(page).toHaveURL(/#\/training/);
  // Sin entradas del navegador, iOS no tiene fotos de pantallas anteriores que enseñar al volver.
  expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(3);
});
