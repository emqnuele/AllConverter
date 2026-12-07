import { join } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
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
  await expect(page.getByRole("heading", { level: 1, name: "Remove backgrounds and noise with AI" })).toBeVisible();
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "AI", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "AI tools" })).toBeVisible();
});

test("removes the background on the device, keeping the subject", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  const model = page.waitForResponse((r) => r.url().endsWith(".onnx"));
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

  // the model travels compressed and is kept whole for the next visit
  expect((await model).headers()["content-encoding"]).toBe("br");
  const cached = await page.evaluate(async () => {
    const cache = await caches.open("allconverter-models-v1");
    return Promise.all((await cache.keys()).map(async (r) => [new URL(r.url).pathname, (await (await cache.match(r))!.arrayBuffer()).byteLength]));
  });
  expect(cached).toEqual([["/models/isnet-general-use-q8-v1.onnx", 44_344_797]]);

  await row(page, "astronaut.jpg").getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("preview-image")).toHaveAttribute("alt", "Background removed");
  await dialog.getByRole("radio", { name: "Before" }).click();
  await expect(dialog.getByTestId("preview-image")).toHaveAttribute("alt", "Original");
  await dialog.getByRole("button", { name: "Close" }).click();
});

test("the high quality model warns about its download, cuts out the subject and is remembered", async ({ page }) => {
  await page.goto("/ai/remove-background");
  await addFiles(page, ["astronaut.jpg"]);
  await expect(page.getByRole("radio", { name: "Fast" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "High quality" }).click();
  await expect(page.getByText("downloads about 100 MB once")).toBeVisible();
  // a desktop browser gets no phone warning
  await expect(page.getByTestId("phone-warning")).toHaveCount(0);
  const model = page.waitForResponse((r) => r.url().includes("/models/birefnet-lite-"));
  const started = Date.now();
  await page.getByRole("button", { name: "Start 1 file" }).click();
  const out = await result(page, "astronaut.jpg");
  console.log(`high quality cutout took ${Date.now() - started} ms with ${new URL((await model).url()).pathname}`);
  const img = rgba(out);
  expect([img.w, img.h]).toEqual([448, 448]);
  expect(mean(img, 3, 0.82, 0.02, 0.98, 0.18)).toBeLessThan(12);
  expect(mean(img, 3, 0.15, 0.6, 0.4, 0.85)).toBeGreaterThan(245);
  expect((await model).headers()["content-encoding"]).toBe("br");

  // once the model is on the device the warning gives way, and the choice survives a reload and other pages
  await page.getByRole("button", { name: "Change settings and run again" }).click();
  await expect(page.getByText("already downloaded")).toBeVisible();
  await page.goto("/ai/white-background");
  await addFiles(page, ["astronaut.jpg"]);
  await expect(page.getByRole("radio", { name: "High quality" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Colour" })).toHaveAttribute("aria-checked", "true");
});

test("phones are told the high quality model is not a good fit", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/ai/remove-background");
  await addFiles(page, ["astronaut.jpg"]);
  await expect(page.getByTestId("phone-warning")).toHaveCount(0);
  await page.getByRole("radio", { name: "High quality" }).click();
  await expect(page.getByTestId("phone-warning")).toContainText("Not recommended on phones");
  await context.close();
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
  await page.goto("/ai/remove-background-noise");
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
  await page.goto("/ai/remove-noise-from-video");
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
  // each tool in the batch gets its own settings, under its name
  await expect(page.getByTestId("ai-group")).toHaveText(["Remove background", "Remove noise"]);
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

test("every AI page is prerendered with its own title, description, canonical and structured data", async ({ request }) => {
  const pages: [string, string][] = [
    ["/ai", "AI tools: remove backgrounds and noise"],
    ["/ai/remove-background", "Remove background from image with AI"],
    ["/ai/white-background", "Make background white with AI"],
    ["/ai/change-background-color", "Change background color with AI"],
    ["/ai/blur-background", "Blur background with AI"],
    ["/ai/remove-background-noise", "Remove background noise from audio with AI"],
    ["/ai/remove-noise-from-video", "Remove noise from video with AI"],
    ["/ai/remove-wind-noise", "Remove wind noise with AI"],
    ["/ai/clean-up-audio", "Clean up audio with AI"],
  ];
  const descriptions = new Set<string>();
  for (const [path, title] of pages) {
    const html = await (await request.get(path)).text();
    expect(html, path).toContain(`<title>${title}`);
    expect(html, path).toContain(`<link rel="canonical" href="https://allconverter.emqnuele.dev${path}" />`);
    descriptions.add(/<meta name="description" content="([^"]+)"/.exec(html)![1]!);
    const ld = [...html.matchAll(/<script type="application\/ld\+json" data-ld>(.*?)<\/script>/g)].flatMap((m) => JSON.parse(m[1]!)["@graph"]);
    const types = ld.map((o) => o["@type"]);
    expect(types, path).toContain("FAQPage");
    expect(types, path).toContain("BreadcrumbList");
    if (path !== "/ai") {
      expect(types, path).toContain("HowTo");
      // the page's own questions come before the shared ones
      expect(ld.find((o) => o["@type"] === "FAQPage").mainEntity.length, path).toBeGreaterThanOrEqual(6);
      // the how-it-works text is in the static html, before any script runs
      expect(html, path).toContain("How it works");
    }
  }
  expect(descriptions.size).toBe(pages.length);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const [path] of pages) expect(sitemap).toContain(`https://allconverter.emqnuele.dev${path}</loc>`);
  const llms = await (await request.get("/llms.txt")).text();
  expect(llms).toContain("## AI tools");
  expect(llms).toContain("[Remove wind noise](https://allconverter.emqnuele.dev/ai/remove-wind-noise.md)");
});

test("every page has a markdown copy, by address and by asking for it, and the catalogue lists them", async ({ request }) => {
  const html = await (await request.get("/pdf/translate")).text();
  expect(html).toContain('<link rel="alternate" type="text/markdown" href="https://allconverter.emqnuele.dev/pdf/translate.md"');
  const graph = JSON.parse(/<script type="application\/ld\+json" data-ld>(.*?)<\/script>/.exec(html)![1]!)["@graph"];
  const page = graph.find((o: { "@type": string }) => o["@type"] === "WebPage");
  expect(page.mainEntity["@id"]).toBe("https://allconverter.emqnuele.dev/pdf/translate#app");
  expect(graph.map((o: { "@id"?: string }) => o["@id"])).toContain(page.mainEntity["@id"]);

  const byAddress = await request.get("/pdf/translate.md");
  expect(byAddress.headers()["content-type"]).toBe("text/markdown; charset=utf-8");
  expect(byAddress.headers()["x-robots-tag"]).toBe("noindex");
  const md = await byAddress.text();
  expect(md).toContain("# Translate PDF");
  expect(md).toContain("### Is my PDF uploaded?");
  expect(md).not.toContain("<svg");

  const asked = await request.get("/pdf/translate", { headers: { Accept: "text/markdown" } });
  expect(await asked.text()).toBe(md);
  expect(asked.headers()["vary"]).toContain("Accept");

  const tools = await (await request.get("/tools.json")).json();
  const translate = tools.tools.find((t: { url: string }) => t.url.endsWith("/pdf/translate"));
  expect(translate.markdown).toBe("https://allconverter.emqnuele.dev/pdf/translate.md");
  const full = await (await request.get("/llms-full.txt")).text();
  expect(full).toContain("<!-- https://allconverter.emqnuele.dev/pdf/translate -->");
});

test("converter, compressor and home pages link to the AI tools for the same kind of file", async ({ request }) => {
  const links = async (path: string) => [...(await (await request.get(path)).text()).matchAll(/href="(\/ai[^"]*)"/g)].map((m) => m[1]);
  expect(await links("/convert/heic-to-jpg")).toEqual(expect.arrayContaining(["/ai/remove-background", "/ai/upscale-image", "/ai/blur-faces"]));
  expect(await links("/convert/mov-to-mp4")).toEqual(expect.arrayContaining(["/ai/generate-subtitles", "/ai/remove-noise-from-video", "/ai/blur-faces-in-video"]));
  expect(await links("/compress/wav")).toEqual(expect.arrayContaining(["/ai/transcribe-audio", "/ai/remove-background-noise"]));
  // documents have no AI tool of their own, so the page offers none beyond the site-wide list
  expect(await (await request.get("/convert/pdf-to-docx")).text()).not.toContain("Clean it up with AI");
  const home = await links("/");
  expect(home).toEqual(expect.arrayContaining(["/ai", "/ai/remove-background", "/ai/clean-up-audio"]));
});

test("each page starts from its own settings", async ({ page }) => {
  await page.goto("/ai/remove-wind-noise");
  await addFiles(page, ["voice.wav"]);
  await expect(page.getByRole("radio", { name: "Strong" })).toHaveAttribute("aria-checked", "true");
  // moving between pages inside the app applies the next page's settings to the files already there
  await page.evaluate(() => {
    history.pushState(null, "", "/ai/clean-up-audio");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page).toHaveTitle(/^Clean up audio/);
  await expect(page.getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  // the main background remover keeps the canvas, and crop is one switch away
  await page.goto("/ai/remove-background");
  await addFiles(page, ["astronaut.jpg"]);
  await expect(page.getByRole("radio", { name: "Transparent" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("switch", { name: "Crop to the subject" })).not.toBeChecked();
});

test("isolation leaves the existing converter working", async ({ page }) => {
  await page.goto("/");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await page.getByRole("button", { name: "Convert 1 file" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save" }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^astronaut\./);
});
