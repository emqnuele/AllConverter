import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { degrees, PDFDocument } from "pdf-lib";
import { WORK } from "./media";

const LINES = ["The quick brown fox jumps", "over the lazy dog near", "the river bank at noon."];

/** A picture of printed text, drawn by the browser, optionally turned a quarter. */
async function textPicture(page: Page, turned = false): Promise<Buffer> {
  const b64 = await page.evaluate(
    ([lines, turned]) => {
      const c = document.createElement("canvas");
      const [w, h] = [1400, 500];
      c.width = turned ? h : w;
      c.height = turned ? w : h;
      const x = c.getContext("2d")!;
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      if (turned) {
        // the picture is stored sideways, and the pdf page's rotation turns it upright again
        x.translate(0, w);
        x.rotate(-Math.PI / 2);
      }
      x.fillStyle = "#111";
      x.font = "56px Georgia, serif";
      (lines as string[]).forEach((l, i) => x.fillText(l, 60, 120 + i * 110));
      return c.toDataURL("image/png").split(",")[1]!;
    },
    [LINES, turned] as const,
  );
  return Buffer.from(b64, "base64");
}

const uploadsOf = (page: Page) => {
  const list: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && list.push(r.url()));
  return list;
};

test("reads the text in a picture on the device", async ({ page }) => {
  const uploads = uploadsOf(page);
  await page.goto("/convert/png-to-txt");
  const png = await textPicture(page);
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles({ name: "note.png", mimeType: "image/png", buffer: png });
  const row = page.locator("li").filter({ hasText: "note.png" }).first();
  await page.getByRole("button", { name: /^Convert/ }).first().click();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), row.getByRole("button", { name: "Save" }).click()]);
  const path = join(WORK, "..", "outputs", "ocr-" + download.suggestedFilename());
  await download.saveAs(path);
  const text = readFileSync(path, "utf8").replace(/\s+/g, " ");
  expect(text).toContain("quick brown fox");
  expect(text).toContain("lazy dog");
  expect(uploads).toEqual([]);
});

test("makes a scanned PDF searchable on the device, rotated pages included", async ({ page }) => {
  const uploads = uploadsOf(page);
  await page.goto("/");
  const doc = await PDFDocument.create();
  const upright = await doc.embedPng(await textPicture(page));
  const p1 = doc.addPage([700, 250]);
  p1.drawImage(upright, { x: 0, y: 0, width: 700, height: 250 });
  const sideways = await doc.embedPng(await textPicture(page, true));
  // stored 250 wide and 700 tall, shown turned a quarter so it reads as a 700 by 250 page
  const p2 = doc.addPage([250, 700]);
  p2.drawImage(sideways, { x: 0, y: 0, width: 250, height: 700 });
  p2.setRotation(degrees(90));
  const scan = join(WORK, "scan.pdf");
  writeFileSync(scan, await doc.save());

  await page.goto("/pdf/ocr");
  await page.locator("input[type=file]").first().setInputFiles(scan);
  await page.getByRole("button", { name: "Make searchable" }).click();
  await expect(page.getByText(/is now searchable/)).toBeVisible({ timeout: 120_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download", exact: true }).click()]);
  const out = join(WORK, "..", "outputs", "ocr-scan.pdf");
  await download.saveAs(out);

  // pymupdf, on the server side of the project, checks the words and where they sit on the page as shown
  const report = JSON.parse(
    execFileSync("uv", ["run", "python", "-I", "-c", `
import json, sys, pymupdf
doc = pymupdf.open(sys.argv[1])
pages = []
for page in doc:
    words = page.get_text("words")
    fox = [w for w in words if w[4].lower().startswith("fox")]
    # words come in the unrotated page's space; the rotation matrix puts them where a reader sees them
    box = pymupdf.Rect(fox[0][:4]) * page.rotation_matrix if fox else None
    pages.append({"text": page.get_text(), "fox": [box.x0, box.y0, box.x1, box.y1] if box else None, "w": page.rect.width, "h": page.rect.height})
print(json.dumps(pages))
`, out], { cwd: join(import.meta.dirname, "..", ".."), encoding: "utf8" }),
  ) as { text: string; fox: number[] | null; w: number; h: number }[];
  for (const p of report) {
    expect(p.text.replace(/\s+/g, " ")).toContain("quick brown fox");
    // the page as shown is 700 by 250 both times, and "fox" ends the first line, after 85 pixels of the picture
    expect([Math.round(p.w), Math.round(p.h)]).toEqual([700, 250]);
    const [x0, y0, , y1] = p.fox!;
    expect(x0).toBeGreaterThan(180);
    expect(x0).toBeLessThan(280);
    expect(y0).toBeGreaterThan(15);
    expect(y1).toBeLessThan(80);
  }
  // the turned page carries its words exactly where the upright one does
  report[1]!.fox!.forEach((v, i) => expect(Math.abs(v - report[0]!.fox![i]!)).toBeLessThan(4));
  expect(uploads).toEqual([]);
});
