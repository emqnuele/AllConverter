import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIXTURES, WORK, mean, rgba } from "./media";
import { execFileSync } from "node:child_process";

/** the save options live behind the editor's export button */
async function openExport(page: Page) {
  const button = page.getByRole("button", { name: "Export", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
}

async function pickFormat(page: Page, label: string) {
  await openExport(page);
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${label}`) }).click();
}

async function save(page: Page, button: string, to: string): Promise<string> {
  await openExport(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  const path = join(WORK, "..", "outputs", to + "-" + download.suggestedFilename());
  await download.saveAs(path);
  await page.keyboard.press("Escape");
  return path;
}

/** mean of one channel over a patch of the live preview, in fractions of the canvas */
const shown = (page: Page, channel: number, x0: number, y0: number, x1: number, y1: number) =>
  page.getByRole("img", { name: /Preview of/ }).evaluate(
    (c: HTMLCanvasElement, [ch, a, b, e, f]) => {
      const d = c.getContext("2d")!.getImageData(Math.round(a * c.width), Math.round(b * c.height), Math.max(1, Math.round((e - a) * c.width)), Math.max(1, Math.round((f - b) * c.height))).data;
      let sum = 0;
      for (let i = ch; i < d.length; i += 4) sum += d[i]!;
      return sum / (d.length / 4);
    },
    [channel, x0, y0, x1, y1] as const,
  );

test("the image editor inverts a photo with the curve and fills it with a blended layer", async ({ page }) => {
  await page.goto("/image");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
  const plain = rgba(await save(page, "Save image", "plain"));
  await expect.poll(() => shown(page, 1, 0.1, 0.1, 0.3, 0.3)).toBeGreaterThan(0);
  const before = await shown(page, 1, 0.1, 0.1, 0.3, 0.3);

  await page.getByRole("button", { name: "Curves", exact: true }).click();
  await page.getByRole("button", { name: "Invert" }).click();
  // the preview is drawn by a worker, so it catches up a moment later
  await expect.poll(async () => Math.abs(before + (await shown(page, 1, 0.1, 0.1, 0.3, 0.3)) - 255)).toBeLessThan(12);
  const inverted = rgba(await save(page, "Save image", "inverted"));
  // the curve maps black to white, so a mid grey patch lands on the opposite side of 128
  const a = mean(plain, 1, 0.1, 0.1, 0.3, 0.3);
  const b = mean(inverted, 1, 0.1, 0.1, 0.3, 0.3);
  expect(Math.abs(a + b - 255)).toBeLessThan(12);

  await page.getByRole("button", { name: "Reset" }).first().click();
  await page.getByRole("button", { name: "Layers", exact: true }).click();
  await page.getByRole("button", { name: "Add rectangle" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Rectangle" })).toBeVisible();
  await expect.poll(() => shown(page, 2, 0.45, 0.45, 0.55, 0.55)).toBeGreaterThan(mean(plain, 2, 0.45, 0.45, 0.55, 0.55) + 20);
  const layered = rgba(await save(page, "Save image", "layered"));
  // a 35% wide blue rectangle sits in the middle of the frame
  expect(mean(layered, 2, 0.45, 0.45, 0.55, 0.55)).toBeGreaterThan(mean(plain, 2, 0.45, 0.45, 0.55, 0.55) + 20);
});

test("the video editor adds an overlay and a transition and still saves", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("s");
  await page.getByRole("button", { name: "Cut", exact: true }).click();
  await page.getByRole("button", { name: "Dip to black" }).click();
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: "Add ellipse" }).click();
  await page.locator("input[multiple]").setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await page.getByRole("button", { name: "Add astronaut.jpg at the playhead" }).click();
  await expect(page.getByLabel("Graphics").getByText("astronaut")).toBeVisible();
  await pickFormat(page, "WEBM");
  const out = await save(page, "Save video", "studio");
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  expect(dur).toBeGreaterThan(1);
});

test("the video editor recolours a stretch with a palette, pastes it again and saves through a hitchcock cut", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Colour", exact: true }).click();
  await page.getByRole("button", { name: /Pocket green/ }).click();
  await expect(page.getByTitle("Open it to change it")).toHaveText("Pocket green");
  // copy the selected effect and paste it a second later
  await page.keyboard.press("ControlOrMeta+c");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ControlOrMeta+v");
  await expect(page.getByTitle(/^Pocket green:/)).toHaveCount(2);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("s");
  await page.getByRole("button", { name: "Cut", exact: true }).click();
  await page.getByRole("button", { name: "Hitchcock" }).click();
  await pickFormat(page, "WEBM");
  const out = await save(page, "Save video", "palette");
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  expect(dur).toBeGreaterThan(1);
});

test("the video editor keeps added files as clips, reorders them and exports both without joining first", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([multiple])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  const one = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(WORK, "talk.webm")]).toString());
  const two = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(WORK, "talk.mp4")]).toString());
  await page.locator("input[multiple]").setInputFiles(join(WORK, "talk.mp4"));
  const pool = page.getByRole("list", { name: "Media" });
  await expect(pool.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Add talk.mp4 at the end" }).click();
  await page.getByRole("button", { name: "Cut", exact: true }).click();
  const clips = page.getByRole("list", { name: "Clips in play order" }).getByRole("listitem");
  await expect(clips).toHaveCount(2);
  await expect(clips.nth(1)).toContainText("talk.mp4");
  await page.getByRole("button", { name: "Move clip 2 earlier" }).click();
  await expect(clips.nth(0)).toContainText("talk.mp4");
  const out = await save(page, "Save video", "pool");
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  expect(Math.abs(dur - (one + two))).toBeLessThan(0.6);
});

test("the video editor shortcuts keep working after a control is clicked", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.keyboard.press("Shift+ArrowRight");
  await page.getByLabel("Timeline zoom").click();
  await page.keyboard.press("s");
  await expect(page.getByTitle(/^Clip 2:/)).toBeVisible();
});

test("the video editor takes a shortcut pressed straight after a click", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Colour", exact: true }).click();
  await page.getByRole("button", { name: /Pocket green/ }).click();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("s");
  await expect(page.getByTitle(/^Clip 2:/)).toBeVisible();
});

test("the video editor sets the video on a gradient card, zooms in and finds the pauses", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("radio", { name: "Dusk" }).click();
  await page.getByRole("button", { name: "Zoom", exact: true }).click();
  await page.keyboard.press("z");
  await expect(page.getByRole("button", { name: /^Zoom 1/ })).toBeVisible();
  await page.getByRole("button", { name: "Cut", exact: true }).click();
  await page.getByRole("button", { name: "Find the pauses" }).click();
  await expect(page.getByText(/pauses? ?,|No pauses left/).first()).toBeVisible();
  await pickFormat(page, "WEBM");
  const out = await save(page, "Save video", "card");
  const still = join(WORK, "..", "outputs", "card-frame.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", out, "-frames:v", "1", still]);
  const img = rgba(still);
  // the corners show the warm gradient, not the test picture
  expect(mean(img, 0, 0, 0, 0.03, 0.03)).toBeGreaterThan(200);
  expect(mean(img, 2, 0, 0, 0.03, 0.03)).toBeLessThan(170);
});

test("the video editor puts the card on a moving background that flows through the export", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Style", exact: true }).click();
  await page.getByRole("radio", { name: "Mesh" }).click();
  await expect(page.getByRole("radio", { name: "Mesh" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Try another palette" }).click();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: join(process.env.E2E_SHOTS, "style-panel.png") });
  // the light mesh replaces the black of the plain canvas around the card
  await expect.poll(() => shown(page, 0, 0, 0, 0.04, 0.04)).toBeGreaterThan(20);
  await pickFormat(page, "WEBM");
  const out = await save(page, "Save video", "animated");
  const frame = (at: number) => {
    const still = join(WORK, "..", "outputs", `animated-${at}.png`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", out, "-frames:v", "1", still]);
    return rgba(still);
  };
  const a = frame(0.2);
  const b = frame(2.5);
  const corner = (img: ReturnType<typeof rgba>) => [0, 1, 2].map((ch) => mean(img, ch, 0, 0, 0.08, 0.08));
  const moved = corner(a).reduce((d, v, i) => d + Math.abs(v - corner(b)[i]!), 0);
  expect(moved).toBeGreaterThan(6);
});

test("auto zoom finds where the action is in a screen recording", async ({ page }) => {
  // a still white screen where only a small dark pointer moves, near the top left
  const screen = join(WORK, "screen.webm");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:size=640x360:rate=25:duration=8", "-f", "lavfi", "-i", "color=black:size=10x14:rate=25", "-filter_complex", "[0][1]overlay=x='40+60*mod(t,2)':y='50+30*mod(t,1.5)':enable='between(t,1,6)':shortest=1", "-c:v", "libvpx-vp9", "-b:v", "200k", "-deadline", "realtime", screen]);
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(screen);
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Zoom", exact: true }).click();
  await page.getByRole("button", { name: "Zoom on the action" }).click();
  await expect(page.getByText(/Added \d+ zoom/)).toBeVisible();
  await expect(page.getByTitle(/^Zoom [\d.]+×/).first()).toBeVisible();
  // the zoom holds the top left, where the pointer moves, so a saved frame is mostly that corner, magnified
  await page.getByRole("button", { name: /^Zoom 1/ }).click();
  await pickFormat(page, "WEBM");
  const out = await save(page, "Save video", "zoomed");
  const still = join(WORK, "..", "outputs", "zoomed-frame.png");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "3", "-i", out, "-frames:v", "1", still]);
  const img = rgba(still);
  let dark = 0;
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i]! < 80) dark++;
  // a 10 × 14 pointer is 0.06% of the plain frame; zoomed 2× it covers about four times as much
  expect(dark / (img.w * img.h)).toBeGreaterThan(0.0012);
});

test("a converted photo opens in the image editor, and its landing pages open the right tool", async ({ page, request }) => {
  await page.goto("/");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await page.getByRole("button", { name: /^Convert 1 file/ }).click();
  await page.getByRole("button", { name: /in another tool/ }).click();
  await page.getByRole("menuitem", { name: "Edit in the image editor" }).click();
  await expect(page).toHaveURL(/\/image$/);
  await expect(page.getByRole("img", { name: /Preview of astronaut/ })).toBeVisible();

  await page.goto("/image/remove-objects");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByRole("heading", { name: "Retouch", level: 2 })).toBeVisible();
  // the landing page opens on the AI eraser; the clone brush is one click away
  await expect(page.getByRole("radio", { name: "AI erase", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "Clone", exact: true })).toBeVisible();

  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["/image/remove-objects", "/image/curves", "/video/zoom-screen-recording", "/video/remove-silence"]) expect(sitemap).toContain(`${path}</loc>`);
});

test("the video editor marks the tool that holds a change and asks before throwing the edit away", async ({ page }) => {
  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  const zoom = page.getByRole("button", { name: "Zoom", exact: true });
  await expect(zoom).not.toHaveAttribute("title", /changed/);
  await zoom.click();
  await page.keyboard.press("z");
  await expect(zoom).toHaveAttribute("title", /changed/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  await page.getByRole("button", { name: "Discard edits?" }).click();
  await expect(page.getByRole("button", { name: "Record with your camera" })).toBeVisible();
});

test("the image editor marks the tools that hold a change and asks before closing an edited picture", async ({ page }) => {
  const photo = page.locator("input[type=file]:not([webkitdirectory])").first();
  await page.goto("/image");
  await photo.setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  await expect(filters).not.toHaveAttribute("title", /changed/);
  // nothing edited yet: one click closes
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByText("Drop images here")).toBeVisible();
  await photo.setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await page.getByRole("button", { name: "Crop", exact: true }).click();
  await page.getByRole("button", { name: /Rotate right|Rotate 90/ }).first().click();
  await expect(page.getByRole("button", { name: "Crop", exact: true })).toHaveAttribute("title", /changed/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "Discard edits?" })).toBeVisible();
  // the question goes away on its own and the picture stays
  await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
});

/** the css width of a stage canvas, which grows with the zoom */
const cssWidth = (page: Page, name: string | RegExp) => page.getByRole("img", { name }).evaluate((c) => c.getBoundingClientRect().width);

test("the image, video and mockup stages zoom in and back to fit", async ({ page }) => {
  await page.goto("/image");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(FIXTURES, "astronaut.jpg"));
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
  const fitted = await cssWidth(page, /Preview of/);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => cssWidth(page, /Preview of/)).toBeGreaterThan(fitted * 1.5);
  await page.keyboard.press("ControlOrMeta+0");
  await expect.poll(() => cssWidth(page, /Preview of/)).toBeLessThan(fitted * 1.05);

  await page.goto("/video");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.webm"));
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
  const video = await cssWidth(page, "Preview of the edited video");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => cssWidth(page, "Preview of the edited video")).toBeGreaterThan(video * 1.2);
  // pinching on a trackpad arrives as a wheel event with ctrl held
  const stage = page.getByRole("img", { name: "Preview of the edited video" });
  const bb = (await stage.boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, 60);
  await page.keyboard.up("Control");
  await expect.poll(() => cssWidth(page, "Preview of the edited video")).toBeLessThan(video * 1.2);

  await page.goto("/mockup");
  await page.getByRole("list", { name: "Start with a device" }).getByRole("button").first().click();
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
  const mock = await cssWidth(page, "Mockup preview");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => cssWidth(page, "Mockup preview")).toBeGreaterThan(mock * 1.2);
  await page.getByRole("button", { name: /^\d+%$/ }).click();
  await expect.poll(() => cssWidth(page, "Mockup preview")).toBeLessThan(mock * 1.05);
});

test("zooming into a large photo swaps in a sharper copy", async ({ page }) => {
  const big = join(WORK, "big-photo.jpg");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=5000x3400", "-frames:v", "1", big]);
  await page.goto("/image");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(big);
  const view = page.getByRole("img", { name: /Preview of/ });
  await expect(view).toBeVisible();
  await expect.poll(() => view.evaluate((c: HTMLCanvasElement) => c.width)).toBe(2048);
  // 100% of a 5000 pixel photo is far past the 2048 pixel screen copy
  await page.getByRole("button", { name: /^\d+%$/ }).click();
  await expect.poll(() => view.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 30_000 }).toBe(4096);
  await page.keyboard.press("ControlOrMeta+0");
  await expect.poll(() => view.evaluate((c: HTMLCanvasElement) => c.width), { timeout: 30_000 }).toBe(2048);
});

test("a backdrop picked on an empty device is still there after a reload, and Ctrl+S saves at once", async ({ page }) => {
  await page.goto("/mockup");
  await page.getByRole("list", { name: "Start with a device" }).getByRole("button").first().click();
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
  await page.keyboard.press("b");
  // a look that isn't the one in use; their titles read "name, category"
  const pick = page.locator("button[aria-pressed='false'][title*=', ']").last();
  const title = (await pick.getAttribute("title"))!;
  await pick.click();
  await expect(page.locator(`button[title="${title}"]`)).toHaveAttribute("aria-pressed", "true");
  // the shortcut saves straight away instead of waiting for the editor to settle, and the browser's own save page is held off
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByRole("button", { name: /^Saved in this browser/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
  await page.keyboard.press("b");
  await expect(page.locator(`button[title="${title}"]`)).toHaveAttribute("aria-pressed", "true");
});

test("an empty device that was only opened comes back after a reload", async ({ page }) => {
  await page.goto("/mockup");
  await page.getByRole("list", { name: "Start with a device" }).getByRole("button").first().click();
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
  // no ctrl+s here: the autosave alone has to keep it, since the button says it is saved
  await expect(page.getByRole("button", { name: /^Saved in this browser/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("allconverter"); r.onsuccess = () => { const q = r.result.transaction("projects").objectStore("projects").getAllKeys(); q.onsuccess = () => ok(q.result); }; }))).toContain("mockup");
  await page.reload();
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
});

test("a mockup with a screen recording goes over to the video editor", async ({ page }) => {
  await page.goto("/mockup");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "screen.webm"));
  await expect(page.getByRole("img", { name: "Mockup preview" })).toBeVisible();
  await page.getByRole("button", { name: "Motion", exact: true }).click();
  await page.getByRole("button", { name: "Open in the video editor" }).click();
  // a failed render leaves an alert on the mockup page; showing its text makes the failure readable
  const alert = page.getByRole("alert").first();
  await expect(page.getByRole("img", { name: "Preview of the edited video" }).or(alert)).toBeVisible({ timeout: 90_000 });
  if (await alert.isVisible()) throw new Error(`handoff failed: ${await alert.innerText()}`);
  await expect(page).toHaveURL(/\/video$/);
  await expect(page.getByRole("img", { name: "Preview of the edited video" })).toBeVisible();
});
