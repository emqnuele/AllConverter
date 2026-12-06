import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIXTURES, WORK, mean, rgba } from "./media";
import { execFileSync } from "node:child_process";

async function save(page: Page, button: string, to: string): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  const path = join(WORK, "..", "outputs", to + "-" + download.suggestedFilename());
  await download.saveAs(path);
  return path;
}

test("the image editor inverts a photo with the curve and fills it with a blended layer", async ({ page }) => {
  await page.goto("/image");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
  const plain = rgba(await save(page, "Save image", "plain"));

  await page.getByRole("button", { name: "Curves", exact: true }).click();
  await page.getByRole("button", { name: "Invert" }).click();
  const inverted = rgba(await save(page, "Save image", "inverted"));
  // the curve maps black to white, so a mid grey patch lands on the opposite side of 128
  const a = mean(plain, 1, 0.1, 0.1, 0.3, 0.3);
  const b = mean(inverted, 1, 0.1, 0.1, 0.3, 0.3);
  expect(Math.abs(a + b - 255)).toBeLessThan(12);

  await page.getByRole("button", { name: "Reset" }).first().click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Add rectangle" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Rectangle" })).toBeVisible();
  const layered = rgba(await save(page, "Save image", "layered"));
  // a 35% wide blue rectangle sits in the middle of the frame
  expect(mean(layered, 2, 0.45, 0.45, 0.55, 0.55)).toBeGreaterThan(mean(plain, 2, 0.45, 0.45, 0.55, 0.55) + 20);
});

test("the video editor adds an overlay and a transition and still saves", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Motion", exact: true }).click();
  await page.getByRole("button", { name: "Dip to black" }).click();
  await page.getByRole("button", { name: "Overlay", exact: true }).click();
  await page.getByRole("button", { name: "Add ellipse" }).click();
  await page.getByLabel("Format").selectOption("webm");
  const out = await save(page, "Save video", "studio");
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  expect(dur).toBeGreaterThan(1);
});

test("the video editor joins a second clip after the first", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([multiple])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  const before = await page.locator("p", { hasText: /^Result/ }).first().textContent();
  await page.locator("input[multiple]").setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByText("-joined.webm").or(page.getByText(/joined/))).toBeVisible({ timeout: 60_000 });
  expect(before).toBeTruthy();
});
