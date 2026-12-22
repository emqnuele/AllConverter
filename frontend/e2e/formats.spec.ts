import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { FIXTURES, WORK, mean, rgba } from "./media";

const fixture = (name: string) => join(FIXTURES, name);

async function saveFrom(page: Page, button: Locator, to: string): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const path = join(WORK, "..", "outputs", to + "-" + download.suggestedFilename());
  await download.saveAs(path);
  return path;
}

/** Converts one file on the home page into the target picked from its row's menu, and saves the result. */
async function convert(page: Page, file: string, target: string): Promise<string> {
  await page.goto("/");
  const name = file.split("/").pop()!;
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(file.startsWith("/") ? file : fixture(file));
  const row = page.locator("li").filter({ hasText: name }).first();
  await row.locator("[aria-haspopup=listbox]").first().click();
  await page.getByRole("listbox").getByRole("option").filter({ hasText: new RegExp(`^\\.${target}(?=[A-Z]|$)`) }).first().click();
  await page.getByRole("button", { name: /^Convert/ }).first().click();
  return saveFrom(page, row.getByRole("button", { name: "Save" }), target);
}

test("decodes a RAW photo on the device", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  const out = await convert(page, "astronaut.dng", "jpg");
  const img = rgba(out);
  expect(img.w).toBeGreaterThan(200);
  expect(uploads).toEqual([]);
});

test("converts an OpenType font to WOFF2 and TTF", async ({ page }) => {
  expect(readFileSync(await convert(page, "fixture.otf", "woff2")).subarray(0, 4).toString("latin1")).toBe("wOF2");
  const ttf = readFileSync(await convert(page, "fixture.otf", "ttf"));
  expect(ttf.readUInt32BE(0)).toBe(0x00010000);
});

test("turns a photo into an SVG", async ({ page }) => {
  const svg = readFileSync(await convert(page, "astronaut.jpg", "svg"), "utf8");
  expect(svg).toContain("<svg");
  // a photo becomes hundreds of shapes in many colours, not one blob
  expect((svg.match(/<path/g) ?? []).length).toBeGreaterThan(200);
  expect(new Set(svg.match(/fill="#[0-9A-F]{6}"/g)).size).toBeGreaterThan(50);
});

test("converts SRT subtitles to WebVTT and ASS", async ({ page }) => {
  const vtt = readFileSync(await convert(page, "sample.srt", "vtt"), "utf8");
  expect(vtt).toMatch(/^WEBVTT/);
  expect(vtt).toContain("00:00:01.000 --> 00:00:03.500");
  const ass = readFileSync(await convert(page, "sample.srt", "ass"), "utf8");
  expect(ass).toContain("[Events]");
  expect(ass).toContain("Second line\\Nwith a break.");
});

test("opens a RAR archive and saves its files again as a ZIP", async ({ page }) => {
  await page.goto("/archive");
  await page.locator("input[type=file]").first().setInputFiles(fixture("rar3-subdirs.rar"));
  await expect(page.getByTestId("archive-open")).toBeVisible();
  const zip = await saveFrom(page, page.getByTestId("archive-save-all"), "rar");
  const listing = execFileSync("unzip", ["-Z1", zip]).toString();
  expect(listing).toContain("sub/dir2/file2.txt");
});

test("packs files into a TAR.GZ", async ({ page }) => {
  await page.goto("/archive");
  await page.locator("input[type=file]").first().setInputFiles([fixture("sample.srt"), fixture("astronaut.jpg")]);
  await expect(page.getByTestId("archive-pack")).toBeVisible();
  await page.getByText("TAR.GZ", { exact: true }).click();
  const tgz = await saveFrom(page, page.getByTestId("archive-pack-button"), "packed");
  const listing = execFileSync("tar", ["-tzf", tgz]).toString().split("\n");
  expect(listing).toEqual(expect.arrayContaining(["sample.srt", "astronaut.jpg"]));
});

test("shifts subtitle timings in the subtitle editor", async ({ page }) => {
  await page.goto("/subtitles");
  await page.locator("input[type=file]").first().setInputFiles(fixture("sample.srt"));
  await expect(page.getByTestId("subtitle-studio")).toBeVisible();
  await page.getByLabel("Shift by seconds").fill("1.5");
  await page.getByTestId("shift").click();
  // an srt is offered as vtt, the usual reason to open one; it can still be saved as it came
  await page.getByRole("radio", { name: "SRT" }).click();
  const srt = readFileSync(await saveFrom(page, page.getByTestId("save-subtitles"), "shifted"), "utf8");
  expect(srt).toContain("00:00:02,500 --> 00:00:05,000");
});

test("a recipe runs on a batch and comes back from its link", async ({ page, context }) => {
  await page.goto("/recipes");
  await expect(page.getByTestId("recipes")).toBeVisible();
  await page.locator("input[type=file]").first().setInputFiles([fixture("astronaut.jpg"), fixture("astronaut.dng")]);
  await page.getByTestId("run-recipe").click();
  await expect(page.locator("[data-testid=recipe-job][data-status=done]")).toHaveCount(2);
  const zip = await saveFrom(page, page.getByTestId("recipe-save-all"), "recipe");
  expect(execFileSync("unzip", ["-Z1", zip]).toString().trim().split("\n")).toHaveLength(2);

  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByTestId("copy-recipe-link").click();
  await expect(page).toHaveURL(/#r=/);
  const steps = await page.getByTestId("recipe-step").count();
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByTestId("recipe-from-link")).toBeVisible();
  await expect(other.getByTestId("recipe-step")).toHaveCount(steps);
});

test("files shared from another app land in the converter, and results go to the share sheet", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { shared: string[] }).shared = [];
    navigator.canShare = (d) => Boolean(d?.files?.length);
    navigator.share = async (d) => void (window as unknown as { shared: string[] }).shared.push(...(d?.files ?? []).map((f) => f.name));
  });
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  // what the Android share sheet sends: a multipart post to the manifest's share_target action
  await page.evaluate(() => {
    const form = Object.assign(document.createElement("form"), { method: "POST", action: "/share-target", enctype: "multipart/form-data", id: "share" });
    form.append(Object.assign(document.createElement("input"), { type: "file", name: "files", multiple: true, id: "share-files" }));
    document.body.append(form);
  });
  await page.setInputFiles("#share-files", [fixture("astronaut.jpg")]);
  await page.evaluate(() => (document.getElementById("share") as HTMLFormElement).submit());
  await page.waitForURL("/");
  const row = page.locator("li").filter({ hasText: "astronaut.jpg" }).first();
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => caches.has("share-target"))).toBe(false);

  await page.getByRole("button", { name: /^Convert/ }).first().click();
  await expect(row.getByRole("button", { name: "Save" })).toBeVisible();
  await row.getByTestId("share-result").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual([expect.stringMatching(/^astronaut\./)]);
});

/** Layers of a PSD as (name, left, top, width, height, opacity), read the way Photoshop does. */
function psdLayers(path: string): { name: string; w: number; h: number; opacity: number }[] {
  const b = readFileSync(path);
  expect(b.subarray(0, 4).toString("latin1")).toBe("8BPS");
  let at = 26;
  at += 4 + b.readUInt32BE(at);
  at += 4 + b.readUInt32BE(at);
  at += 4 + 4; // section length, then layer info length
  const count = Math.abs(b.readInt16BE(at));
  at += 2;
  const out: { name: string; w: number; h: number; opacity: number }[] = [];
  for (let i = 0; i < count; i++) {
    const [top, left, bottom, right] = [0, 4, 8, 12].map((o) => b.readInt32BE(at + o)) as [number, number, number, number];
    const channels = b.readUInt16BE(at + 16);
    at += 18 + channels * 6 + 8;
    const opacity = b[at]!;
    at += 4;
    const extra = b.readUInt32BE(at);
    const extraAt = at + 4;
    let p = extraAt + 4 + b.readUInt32BE(extraAt);
    p += 4 + b.readUInt32BE(p);
    const name = b.subarray(p + 1, p + 1 + b[p]!).toString("latin1");
    out.push({ name, w: right - left, h: bottom - top, opacity });
    at = extraAt + extra;
  }
  return out;
}

test("saves a photo as a Photoshop file and opens it again", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => r.url().includes("/api/jobs") && uploads.push(r.url()));
  const psd = await convert(page, "astronaut.jpg", "psd");
  const layers = psdLayers(psd);
  expect(layers).toHaveLength(1);
  const src = rgba(fixture("astronaut.jpg"));
  // ffmpeg reads the merged picture on its own, so it checks the encoder independently
  const merged = rgba(psd);
  expect([merged.w, merged.h]).toEqual([src.w, src.h]);
  expect(Math.abs(mean(merged, 0, 0.3, 0.3, 0.7, 0.7) - mean(src, 0, 0.3, 0.3, 0.7, 0.7))).toBeLessThan(3);
  // and back: the PSD is decoded on the device too
  const png = rgba(await convert(page, psd, "png"));
  expect([png.w, png.h]).toEqual([src.w, src.h]);
  expect(uploads).toEqual([]);
});

test("the image editor saves a layered PSD", async ({ page }) => {
  await page.goto("/image");
  await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(fixture("astronaut.jpg"));
  await expect(page.getByRole("img", { name: /Preview of/ })).toBeVisible();
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^PSD/ }).click();
  const path = await saveFrom(page, page.getByRole("button", { name: /^Save image/ }), "studio");
  const layers = psdLayers(path);
  expect(layers.length).toBe(2);
  expect(layers[0]!.name).toBe("Photo");
  // the text layer holds only the text, not a full-size transparent sheet
  expect(layers[1]!.w).toBeLessThan(layers[0]!.w);
});

test("turns a long XML list into JSON and a long CSV into Markdown", async ({ page }) => {
  const xml = join(WORK, "rows.xml");
  writeFileSync(xml, `<list>${Array.from({ length: 60_000 }, (_, i) => `<row id="${i}"/>`).join("")}</list>`);
  const { list } = JSON.parse(readFileSync(await convert(page, xml, "json"), "utf8"));
  expect(list.row).toHaveLength(60_000);
  expect(list.row[59_999]).toEqual({ "@id": "59999" });

  // more rows than a function call takes arguments
  const csv = join(WORK, "rows.csv");
  writeFileSync(csv, "a,b\n" + "1,2\n".repeat(150_000));
  const md = readFileSync(await convert(page, csv, "md"), "utf8");
  expect(md.match(/^\| 1 \| 2 \|$/gm)).toHaveLength(150_000);
});
