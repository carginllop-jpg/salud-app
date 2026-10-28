// Capturas de revisión visual: `npx tsx` no es necesario; se ejecuta con `node --experimental-strip-types`.
import { devices, webkit } from "@playwright/test";

const output = process.argv[2] ?? "screenshots";
const baseURL = process.argv[3] ?? "http://localhost:4173/";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 14 Pro"], colorScheme: "dark", locale: "es-ES" });
const page = await context.newPage();
const shot = (name: string) => page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
await page.clock.setFixedTime(new Date(2026, 9, 26, 10));
await page.goto(baseURL);
await page.getByTestId("profile-cristian").waitFor();
await shot("1-perfiles");
await page.getByTestId("profile-cristian").click();
await shot("2-inicio");
await page.getByTestId("tile-training").click();
await shot("3-entrene");
await page.getByTestId("day-1").click();
await page.getByTestId("weight-0-1").fill("80,5");
await page.getByTestId("reps-0-1").fill("9");
await shot("4-sesion");
await page.goto(`${baseURL}#/diet`);
await page.getByTestId("meal-desayuno").waitFor();
await shot("5-comida");
await page.goto(`${baseURL}#/progress`);
await page.getByTestId("today-weight").fill("82,4");
await page.getByTestId("save-today").click();
await shot("6-mejora");
await page.goto(`${baseURL}#/methods`);
await shot("7-metodos");
await page.goto(`${baseURL}#/settings`);
await shot("8-ajustes");
await browser.close();
