import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

// the translator downloads real language models from mozilla, so this only runs when asked for
test.skip(!process.env.E2E_NETWORK, "set E2E_NETWORK=1 to download the translation models");

async function letterPdf(lines: string[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  lines.forEach((t, i) => page.drawText(t, { x: 60, y: 760 - i * 40, size: 12, font }));
  return Buffer.from(await doc.save());
}

async function translateTo(page: import("@playwright/test").Page, lines: string[], to: string) {
  await page.goto("/pdf/translate");
  await page.locator("input[type=file]").first().setInputFiles({ name: "letter.pdf", mimeType: "application/pdf", buffer: await letterPdf(lines) });
  await page.getByRole("combobox", { name: "Target language" }).selectOption(to);
  const dl = page.waitForEvent("download", { timeout: 240_000 });
  await page.getByRole("button", { name: "Translate", exact: true }).click();
  await expect(page.getByText(/Translated from/)).toBeVisible({ timeout: 240_000 });
  await page.getByRole("button", { name: "Download", exact: true }).click();
  return (await (await import("node:fs/promises")).readFile((await (await dl).path())!, "utf8"));
}

test("translates a pdf on the device with the bundled translator", async ({ page }) => {
  test.setTimeout(300_000);
  const html = await translateTo(page, ["The meeting is planned for next Monday morning.", "Please bring the signed contract and your identity card."], "it");
  expect(html).toContain('lang="it"');
  expect(html.toLowerCase()).toMatch(/lunedì|riunione|contratto/);
});

test("detects the language and goes by way of english", async ({ page }) => {
  test.setTimeout(300_000);
  const html = await translateTo(page, ["La riunione è prevista per lunedì mattina alle nove.", "Per favore porta il contratto firmato e la carta d'identità."], "fr");
  expect(html).toContain("Translated from Italian");
  expect(html.toLowerCase()).toMatch(/réunion|lundi|contrat/);
});
