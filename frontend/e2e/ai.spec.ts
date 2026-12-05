import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIXTURES, WORK, lag, levels, mean, pcm, rgba, streams, RATE } from "./media";

const input = (name: string) => (name === "astronaut.jpg" ? join(FIXTURES, name) : join(WORK, name));

async function addFiles(page: Page, names: string[]) {
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(names.map(input));
}

const row = (page: Page, name: string) => page.getByTestId("ai-row").filter({ hasText: name });

/** Waits for one row to finish and saves its result. */
async function result(page: Page, name: string): Promise<string> {
  const r = row(page, name);
  await expect(r).toHaveAttribute("data-status", "done", { timeout: 90_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), r.getByRole("button", { name: "Save" }).click()]);
  const path = join(WORK, "..", "outputs", download.suggestedFilename());
  await download.saveAs(path);
  return path;
}

test("the page is cross-origin isolated, so the models get threads", async ({ page }) => {
  await page.goto("/ai");
  await expect(page.getByRole("heading", { level: 1, name: "AI tools" })).toBeVisible();
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(page.getByRole("link", { name: "AI tools", exact: true })).toHaveAttribute("aria-current", "page");
});

test("removes the background on the device, keeping the subject", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  await page.goto("/ai/remove-background");
  await addFiles(page, ["astronaut.jpg"]);
  await page.getByRole("button", { name: "Start 1 file" }).click();
  const out = await result(page, "astronaut.jpg");
  expect(out).toMatch(/astronaut-cutout\.png$/);

  const img = rgba(out);
  expect([img.w, img.h]).toEqual([448, 448]);
  // the grey wall in the top right corner is gone, the orange suit is fully kept
  expect(mean(img, 3, 0.82, 0.02, 0.98, 0.18)).toBeLessThan(12);
  expect(mean(img, 3, 0.15, 0.6, 0.4, 0.85)).toBeGreaterThan(245);
  expect(uploads).toEqual([]);

  // the model is kept for the next visit
  const cached = await page.evaluate(async () => (await (await caches.open("allconverter-models-v1")).keys()).map((r) => new URL(r.url).pathname));
  expect(cached).toEqual(["/models/isnet-general-use-q8-v1.onnx"]);

  await row(page, "astronaut.jpg").getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("preview-image")).toHaveAttribute("alt", "Background removed");
  await dialog.getByRole("radio", { name: "Before" }).click();
  await expect(dialog.getByTestId("preview-image")).toHaveAttribute("alt", "Original");
  await dialog.getByRole("button", { name: "Close" }).click();
});

test("the white background page fills the background with white and saves a jpg", async ({ page }) => {
  await page.goto("/ai/white-background");
  await addFiles(page, ["astronaut.jpg"]);
  await expect(page.getByRole("radio", { name: "Colour" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start 1 file" }).click();
  const out = await result(page, "astronaut.jpg");
  expect(out).toMatch(/\.jpg$/);
  const img = rgba(out);
  for (const c of [0, 1, 2]) expect(mean(img, c, 0.82, 0.02, 0.98, 0.18)).toBeGreaterThan(245);
  // the suit stays orange
  expect(mean(img, 0, 0.15, 0.6, 0.4, 0.85) - mean(img, 2, 0.15, 0.6, 0.4, 0.85)).toBeGreaterThan(80);
});

test("cleans a voice recording on the device without moving it in time", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  await page.goto("/ai/remove-audio-noise");
  await addFiles(page, ["voice.wav"]);
  await page.getByRole("button", { name: "Start 1 file" }).click();
  const out = await result(page, "voice.wav");
  expect(out).toMatch(/voice-clean\.wav$/);
  expect(uploads).toEqual([]);

  const clean = pcm(input("clean.wav"));
  const before = levels(clean, pcm(input("voice.wav")));
  const cleaned = pcm(out);
  const after = levels(clean, cleaned);
  // at least 12 dB less noise in the pauses, and the voice keeps nearly all of its level
  expect(after.noise).toBeLessThan(before.noise - 12);
  expect(after.voice).toBeGreaterThan(before.voice - 3);
  // the network's latency is compensated, so the voice lines up with the original within 2 ms
  expect(Math.abs(lag(clean, cleaned))).toBeLessThanOrEqual(RATE / 500);
  expect(Math.abs(cleaned.length - clean.length)).toBeLessThan(RATE / 20);

  await row(page, "voice.wav").getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByRole("dialog").getByTestId("preview-media")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
});

test("cleans the sound of a video and copies the picture untouched", async ({ page }) => {
  await page.goto("/ai/remove-video-noise");
  await addFiles(page, ["talk.webm", "talk.mp4"]);
  await page.getByRole("button", { name: "Start 2 files" }).click();
  const clean = pcm(input("clean.wav"));
  for (const name of ["talk.webm", "talk.mp4"]) {
    const out = await result(page, name);
    const src = streams(input(name)).find((s) => s.codec_type === "video")!;
    const vid = streams(out).find((s) => s.codec_type === "video")!;
    expect(vid.codec_name).toBe(src.codec_name);
    expect(vid.nb_read_packets).toBe(src.nb_read_packets);
    const before = levels(clean, pcm(input(name)));
    const after = levels(clean, pcm(out));
    // on-device RNNoise removes far more than the server's spectral denoiser, which mp4 falls back to where the browser has no aac encoder
    expect(after.noise, name).toBeLessThan(before.noise - 6);
    expect(Math.abs(lag(clean, pcm(out))), name).toBeLessThanOrEqual(RATE / 500);
    expect(after.voice, name).toBeGreaterThan(before.voice - 4);
  }
  // webm holds opus, which every browser can encode, so it never leaves the device
  await expect(row(page, "talk.webm").getByText("Server")).toHaveCount(0);
});

test("formats the browser cannot open are cleaned on the server", async ({ page }) => {
  await page.goto("/ai");
  await addFiles(page, ["voice.wma"]);
  await page.getByRole("button", { name: "Start 1 file" }).click();
  const out = await result(page, "voice.wma");
  expect(out).toMatch(/voice-clean\.mp3$/);
  await expect(row(page, "voice.wma").getByText("Server")).toBeVisible();
  const clean = pcm(input("clean.wav"));
  expect(levels(clean, pcm(out)).noise).toBeLessThan(levels(clean, pcm(input("voice.wma"))).noise - 6);
  // ffmpeg's denoiser answers late; the server trims that back so the sound keeps its timing
  expect(Math.abs(lag(pcm(input("voice.wma")), pcm(out)))).toBeLessThanOrEqual(RATE / 500);
});

test("photos and recordings dropped together each get their own tool and save as one zip", async ({ page }) => {
  await page.goto("/ai");
  await addFiles(page, ["astronaut.jpg", "voice.wav"]);
  await expect(page.getByText("Photos", { exact: true })).toBeVisible();
  await expect(page.getByText("Audio and video", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Strong" }).click();
  await page.getByRole("button", { name: "Start 2 files" }).click();
  await expect(page.getByTestId("ai-row").and(page.locator("[data-status=done]"))).toHaveCount(2, { timeout: 90_000 });
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save all as ZIP" }).click()]);
  expect(zip.suggestedFilename()).toMatch(/^allconverter-ai-.*\.zip$/);
});

test("files the tools don't take are flagged instead of failing", async ({ page }) => {
  await page.goto("/ai");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(row(page, "notes.txt")).toContainText("AI tools take photos, audio and video");
  await expect(page.getByRole("button", { name: /^Start/ })).toHaveCount(0);
});

test("every AI page is prerendered with its own title", async ({ request }) => {
  for (const [path, title] of [
    ["/ai", "AI tools: remove backgrounds and noise"],
    ["/ai/remove-background", "Remove image background with AI"],
    ["/ai/blur-background", "Blur a photo background with AI"],
    ["/ai/remove-video-noise", "Remove background noise from video with AI"],
  ]) {
    const html = await (await request.get(path!)).text();
    expect(html).toContain(`<title>${title}`);
  }
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/ai/remove-audio-noise");
});

test("isolation leaves the existing converter working", async ({ page }) => {
  await page.goto("/");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await page.getByRole("button", { name: "Convert 1 file" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^astronaut\./);
});
