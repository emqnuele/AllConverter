import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

async function tablePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const rows = [["Item", "Qty", "Price"], ["Apples", "3", "4.50"], ["Pears", "12", "9.00"], ["Plums", "7", "2.25"]];
  rows.forEach((r, i) => r.forEach((c, j) => page.drawText(c, { x: 60 + j * 160, y: 760 - i * 24, size: 12, font })));
  return Buffer.from(await doc.save());
}

for (const [target, label] of [["pptx", "PowerPoint"], ["xlsx", "Excel"]] as const) {
  test("converts a pdf to " + target, async ({ page }) => {
    await page.goto("/");
    await page.locator("input[type=file]").first().setInputFiles({ name: "table.pdf", mimeType: "application/pdf", buffer: await tablePdf() });
    await page.getByRole("button", { name: /table\.pdf/ }).first().click();
    await page.getByRole("option", { name: new RegExp(label) }).first().click();
    await page.getByRole("button", { name: /^Convert/ }).last().click();
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Save" }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe("table." + target);
    const buf = await (await import("node:fs/promises")).readFile((await file.path())!);
    expect(buf.subarray(0, 2).toString()).toBe("PK");
  });
}
