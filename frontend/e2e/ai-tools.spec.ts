import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIXTURES, WORK, mean, rgba } from "./media";

const row = (page: Page, name: string) => page.getByTestId("ai-row").filter({ hasText: name });

/** Opens an AI page with one file, runs it and saves the result; nothing may be sent to the conversion api. */
async function run(page: Page, slug: string, file: string): Promise<string> {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  await page.goto(`/ai/${slug}`);
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(file);
  await page.getByRole("button", { name: /^Start/ }).first().click();
  const r = row(page, file.split("/").pop()!);
  await expect(r).toHaveAttribute("data-status", "done", { timeout: 240_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), r.getByRole("button", { name: "Save" }).click()]);
  const path = join(WORK, "..", "outputs", download.suggestedFilename());
  await download.saveAs(path);
  expect(uploads).toEqual([]);
  return path;
}

test("upscales a photo 4× on the device", async ({ page }) => {
  const src = rgba(join(FIXTURES, "astronaut.jpg"));
  const out = rgba(await run(page, "upscale-image", join(FIXTURES, "astronaut.jpg")));
  expect([out.w, out.h]).toEqual([src.w * 4, src.h * 4]);
});

test("finds the face and blurs it, leaving the rest of the photo alone", async ({ page }) => {
  const src = rgba(join(FIXTURES, "astronaut.jpg"));
  const path = await run(page, "blur-faces", join(FIXTURES, "astronaut.jpg"));
  await expect(row(page, "astronaut.jpg")).toContainText(/1 face/);
  const out = rgba(path);
  expect([out.w, out.h]).toEqual([src.w, src.h]);
  // the corner far from the face keeps its pixels
  expect(Math.abs(mean(out, 1, 0.85, 0.85, 0.98, 0.98) - mean(src, 1, 0.85, 0.85, 0.98, 0.98))).toBeLessThan(3);
});

test("transcribes speech into subtitles with Whisper", async ({ page }) => {
  const srt = readFileSync(await run(page, "generate-subtitles", join(FIXTURES, "speech.flac")), "utf8");
  expect(srt).toMatch(/^1\r?\n\d\d:\d\d:\d\d,\d{3} --> \d\d:\d\d:\d\d,\d{3}/);
  expect(srt.replace(/[\d:,\->\s]/g, "").length).toBeGreaterThan(10);
});
