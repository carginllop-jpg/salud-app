// Capturas de revisión visual: `npx tsx` no es necesario; se ejecuta con `node --experimental-strip-types`.
import { devices, webkit } from "@playwright/test";

const output = process.argv[2] ?? "screenshots";
const baseURL = process.argv[3] ?? "http://localhost:4173/";

const browser = await webkit.launch();
const context = await browser.newContext({ ...devices["iPhone 14 Pro"], colorScheme: "dark", locale: "es-ES" });
const page = await context.newPage();
await page.goto(baseURL);
await page.screenshot({ path: `${output}/1-perfiles.png` });
await page.getByTestId("profile-cristian").click();
await page.screenshot({ path: `${output}/2-inicio.png` });
await page.getByTestId("tile-training").click();
await page.screenshot({ path: `${output}/3-entrene.png` });
await page.getByTestId("day-1").click();
await page.getByTestId("weight-0-1").fill("80,5");
await page.getByTestId("reps-0-1").fill("9");
await page.getByTestId("done-0-1").click();
await page.screenshot({ path: `${output}/4-sesion.png` });
await page.goto(`${baseURL}#/diet`);
await page.screenshot({ path: `${output}/5-comida.png` });
await page.goto(`${baseURL}#/progress`);
await page.getByTestId("today-weight").fill("82,4");
await page.getByTestId("save-today").click();
await page.screenshot({ path: `${output}/6-mejora.png` });
await browser.close();
