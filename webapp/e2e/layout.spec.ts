import { expect, test } from "@playwright/test";

const SCREENS = ["#/", "#/training", "#/diet", "#/progress", "#/settings"];

// Lunes, para que el Día 1 aparezca como day-1.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 9, 26, 10));
});

test("ninguna pantalla se desborda horizontalmente y los controles miden al menos 44 pt", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("profile-cristian").click();
  await page.getByTestId("tile-training").click();
  await page.getByTestId("day-1").click();
  const workoutHash = await page.evaluate(() => location.hash);

  for (const hash of [...SCREENS, workoutHash]) {
    await page.goto(`./${hash}`);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `desbordamiento en ${hash}`).toBeLessThanOrEqual(0);
  }

  // Un control pequeño dentro de una etiqueta cuenta con el área táctil de toda la etiqueta.
  const smallTargets = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, input, select, a")]
      .filter((element) => element.offsetParent !== null && !element.closest(".sr-only"))
      .map((element) => ({ element, target: element.closest("label") ?? element }))
      .filter(({ target }) => target.getBoundingClientRect().height < 43.5)
      .map(({ element }) => `${element.tagName.toLowerCase()} "${element.textContent?.trim() ?? ""}" ${element.className}`),
  );
  expect(smallTargets).toEqual([]);
});
