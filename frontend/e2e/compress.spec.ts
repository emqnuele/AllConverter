import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { WORK, pcm, streams } from "./media";

// ci's chromium has no aac encoder, which is exactly where the sound used to vanish without a word
for (const level of ["Smallest", "Balanced"]) {
  test(`compressing a video at ${level} keeps its sound`, async ({ page }) => {
    await page.goto("/compress");
    await page.locator("input[type=file]:not([webkitdirectory])").first().setInputFiles(join(WORK, "talk.mp4"));
    await page.getByRole("button", { name: level, exact: true }).click();
    await page.getByRole("button", { name: /^Compress 1 file/ }).click();
    const save = page.getByRole("button", { name: "Save", exact: true }).first();
    await expect(save).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
    const out = join(WORK, "..", "outputs", `compress-${level}-${download.suggestedFilename()}`);
    await download.saveAs(out);

    expect(streams(out).map((s) => s.codec_type)).toEqual(expect.arrayContaining(["video", "audio"]));
    const before = pcm(join(WORK, "talk.mp4"));
    const after = pcm(out);
    const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
    expect(Math.abs(after.length - before.length)).toBeLessThan(48000 * 0.2);
    expect(rms(after)).toBeGreaterThan(rms(before) * 0.8);
  });
}
