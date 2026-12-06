import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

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
  await page.getByRole("radio", { name: "Text page" }).click();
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

/** A page with the things a layout keeping translation must survive: a centred title, a wrapped paragraph, a table, white text on a dark band and a rotated stamp. */
async function reportPdf() {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  const title = "Monthly sales report";
  page.drawText(title, { x: (595 - bold.widthOfTextAtSize(title, 22)) / 2, y: 770, size: 22, font: bold });
  ["The results of this month were better than we expected, thanks to the new", "customers in the northern region and to the spring promotion that started", "at the beginning of April."].forEach((t, i) =>
    page.drawText(t, { x: 60, y: 720 - i * 15, size: 11, font: regular, color: rgb(0.2, 0.2, 0.2) }),
  );
  [["Product", "Quantity", "Price"], ["Green apples", "30", "45.00"], ["Fresh pears", "12", "9.00"]].forEach((r, i) => r.forEach((c, j) => page.drawText(c, { x: 60 + j * 170, y: 640 - i * 22, size: 11, font: i ? regular : bold })));
  page.drawRectangle({ x: 40, y: 500, width: 515, height: 50, color: rgb(0.1, 0.2, 0.45) });
  page.drawText("Thank you for your order", { x: 60, y: 520, size: 16, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Confidential", { x: 380, y: 300, size: 30, font: bold, color: rgb(0.85, 0.1, 0.1), rotate: degrees(30) });
  return Buffer.from(await doc.save());
}

test("translates a pdf into a new pdf with the same layout", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/pdf/translate");
  await page.locator("input[type=file]").first().setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: await reportPdf() });
  await page.getByRole("combobox", { name: "Target language" }).selectOption("it");
  await page.getByRole("button", { name: "Translate", exact: true }).click();
  await expect(page.getByText(/Translated from English to Italian/).first()).toBeVisible({ timeout: 240_000 });
  await page.getByRole("button", { name: "Save PDF" }).click();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download", exact: true }).click();
  const buf = await (await import("node:fs/promises")).readFile((await (await dl).path())!);
  if (process.env.E2E_SAVE) await (await import("node:fs/promises")).writeFile(process.env.E2E_SAVE, buf);

  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const out = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: false }).promise;
  expect(out.numPages).toBe(1);
  const text = (await (await out.getPage(1)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ").toLowerCase();
  expect(text).toMatch(/vendite|rapporto|mensile/);
  expect(text).toMatch(/grazie/);
  expect(text).toContain("45.00");
  // the english glyphs are gone from the page, not just covered
  expect(text).not.toContain("thank you");
  expect(text).not.toContain("monthly");
});
