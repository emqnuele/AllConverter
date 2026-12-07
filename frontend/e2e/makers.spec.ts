import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import jsQR from "jsqr";
import { FIXTURES, WORK, ffmpeg, mean, rgba } from "./media";

async function save(page: Page, button: RegExp, to: string): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  const path = join(WORK, "..", "outputs", to + "-" + download.suggestedFilename());
  await download.saveAs(path);
  return path;
}

/** What a phone camera would read from the picture, or null. */
function scan(path: string): string | null {
  const img = rgba(path);
  return jsQR(new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.byteLength), img.w, img.h)?.data ?? null;
}

test("makes a QR code that scans, plain and styled with a logo", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && r.method() === "POST" && uploads.push(r.url()));
  await page.goto("/qr-code-generator");
  await page.getByLabel("Link").fill("example.com/hello");
  expect(scan(await save(page, /Save QR code/, "qr-plain"))).toBe("https://example.com/hello");

  await page.getByRole("tab", { name: "Wi-Fi" }).click();
  await page.getByLabel("Network name").fill("Casa; 5G");
  await page.getByLabel("Password").fill("s3cret:pw");
  await page.getByRole("radio", { name: "Rounded" }).first().click();
  await page.getByRole("radio", { name: "Circle" }).click();
  await page.locator("input[type=file]").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByText("H (needed for the logo)")).toBeVisible();
  expect(scan(await save(page, /Save QR code/, "qr-wifi"))).toBe(String.raw`WIFI:T:WPA;S:Casa\; 5G;P:s3cret\:pw;;`);

  await page.getByRole("radio", { name: "SVG" }).click();
  const svg = readFileSync(await save(page, /Save QR code/, "qr-svg"), "utf8");
  expect(svg).toMatch(/^<svg[^>]+viewBox/);
  expect(uploads).toEqual([]);
});

test("builds a favicon package from letters and from a picture", async ({ page }) => {
  await page.goto("/favicon-generator");
  await page.getByLabel("Icon text").fill("AC");
  await expect(page.getByTestId("favicon-html")).toContainText('rel="apple-touch-icon"');
  const zip = unzipSync(readFileSync(await save(page, /Save favicon package/, "favicon-letters")));
  for (const name of ["favicon.ico", "favicon.svg", "favicon-16x16.png", "favicon-32x32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "site.webmanifest", "favicon-snippet.html"])
    expect(Object.keys(zip)).toContain(name);
  const ico = Buffer.from(zip["favicon.ico"]!);
  expect([ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([1, 3]);
  expect(JSON.parse(new TextDecoder().decode(zip["site.webmanifest"])).icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  const apple = Buffer.from(zip["apple-touch-icon.png"]!);
  expect([apple.readUInt32BE(16), apple.readUInt32BE(20)]).toEqual([180, 180]);

  await page.locator("input[type=file]").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByText("astronaut.jpg")).toBeVisible();
  const photo = unzipSync(readFileSync(await save(page, /Save favicon package/, "favicon-photo")));
  // a photo has no vector form, so there is no svg
  expect(Object.keys(photo)).not.toContain("favicon.svg");
  expect(Object.keys(photo)).toContain("icon-maskable-512.png");
});

test("animates pictures into a GIF with every frame", async ({ page }) => {
  const frames = [0, 1, 2].map((i) => {
    const path = join(WORK, `frame-${i + 1}.png`);
    ffmpeg("-f", "lavfi", "-i", `color=c=${["red", "green", "blue"][i]}:s=200x150`, "-frames:v", "1", path);
    return path;
  });
  await page.goto("/gif-maker");
  // given out of order, they are put back in name order
  await page.locator("input[type=file]").first().setInputFiles([frames[2]!, frames[0]!, frames[1]!]);
  await expect(page.getByRole("img", { name: "Preview of the GIF" })).toBeVisible();
  await expect(page.getByText(/Frame \d of 3/)).toBeVisible();
  const gif = await save(page, /Save GIF/, "gif");
  const head = readFileSync(gif).subarray(0, 6).toString("latin1");
  expect(head).toBe("GIF89a");
  const first = rgba(gif);
  expect(first.w).toBe(480);
  expect(first.h).toBe(360);
  // the first frame is the red one
  expect(mean(first, 0, 0.4, 0.4, 0.6, 0.6)).toBeGreaterThan(200);
  expect(mean(first, 1, 0.4, 0.4, 0.6, 0.6)).toBeLessThan(60);

  await page.getByRole("switch", { name: "Boomerang" }).click();
  await expect(page.getByText(/Frame \d of 4/)).toBeVisible();
});

test("lays photos out in a collage at full size", async ({ page }) => {
  const colours = ["red", "lime", "blue"].map((c, i) => {
    const path = join(WORK, `tile-${i}.png`);
    ffmpeg("-f", "lavfi", "-i", `color=c=${c}:s=300x300`, "-frames:v", "1", path);
    return path;
  });
  await page.goto("/collage-maker");
  await page.locator("input[type=file]").first().setInputFiles(colours);
  await expect(page.getByRole("img", { name: "Preview of the collage" })).toBeVisible();
  await page.getByRole("radio", { name: "Columns" }).click();
  const out = rgba(await save(page, /Save collage/, "collage"));
  expect([out.w, out.h]).toEqual([2048, 2048]);
  // three columns, red then green then blue
  expect(mean(out, 0, 0.1, 0.4, 0.2, 0.6)).toBeGreaterThan(200);
  expect(mean(out, 1, 0.45, 0.4, 0.55, 0.6)).toBeGreaterThan(200);
  expect(mean(out, 2, 0.8, 0.4, 0.9, 0.6)).toBeGreaterThan(200);
  // the border is the white background
  expect(mean(out, 1, 0, 0, 0.004, 1)).toBeGreaterThan(240);
});
