// the faces text layers can use, loaded the same way on the page and in the export worker so both draw alike
import caveat400 from "@fontsource/caveat/files/caveat-latin-400-normal.woff2?url";
import caveat700 from "@fontsource/caveat/files/caveat-latin-700-normal.woff2?url";
import dancing400 from "@fontsource/dancing-script/files/dancing-script-latin-400-normal.woff2?url";
import dancing700 from "@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff2?url";
import vibes400 from "@fontsource/great-vibes/files/great-vibes-latin-400-normal.woff2?url";
import outfit from "@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2?url";

export type FontId = "sans" | "outfit" | "serif" | "mono" | "hand" | "script" | "elegant";

interface FontDef {
  label: string;
  family: string;
  faces?: { url: string; weight: string; name: string }[];
}

export const FONTS: Record<FontId, FontDef> = {
  sans: { label: "Sans", family: `system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif` },
  outfit: { label: "Rounded", family: `"AC Outfit", system-ui, sans-serif`, faces: [{ name: "AC Outfit", url: outfit, weight: "100 900" }] },
  serif: { label: "Serif", family: `Georgia, "Times New Roman", Times, serif` },
  mono: { label: "Mono", family: `ui-monospace, Menlo, Consolas, "Courier New", monospace` },
  hand: {
    label: "Handwritten",
    family: `"AC Caveat", cursive`,
    faces: [
      { name: "AC Caveat", url: caveat400, weight: "400" },
      { name: "AC Caveat", url: caveat700, weight: "700" },
    ],
  },
  script: {
    label: "Script",
    family: `"AC Dancing", cursive`,
    faces: [
      { name: "AC Dancing", url: dancing400, weight: "400" },
      { name: "AC Dancing", url: dancing700, weight: "700" },
    ],
  },
  elegant: { label: "Elegant", family: `"AC Vibes", cursive`, faces: [{ name: "AC Vibes", url: vibes400, weight: "400" }] },
};

let loading: Promise<void> | null = null;

/** Registers every bundled face once; where a scope has no font set the canvas falls back to the generic family. */
export function ensureFonts(): Promise<void> {
  loading ??= (async () => {
    const set = (globalThis as unknown as { fonts?: FontFaceSet }).fonts ?? (typeof document !== "undefined" ? document.fonts : undefined);
    if (!set || typeof FontFace === "undefined") return;
    // workers resolve relative urls against the worker script, so every face is made absolute first
    const base = typeof location !== "undefined" ? location.href : undefined;
    await Promise.all(
      Object.values(FONTS).flatMap((f) =>
        (f.faces ?? []).map(async (face) => {
          try {
            const ff = new FontFace(face.name, `url(${new URL(face.url, base).href})`, { weight: face.weight });
            set.add(await ff.load());
          } catch {
            // a face that fails to load leaves its fallback family in place
          }
        }),
      ),
    );
  })();
  return loading;
}

export function fontFor(id: FontId, weight: number, px: number, italic = false): string {
  return `${italic ? "italic " : ""}${weight} ${px}px ${FONTS[id].family}`;
}
