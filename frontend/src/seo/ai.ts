// every public AI tool page; read by the app and by the prerenderer
import type { AiPreset } from "../engine/types";

export type AiGroup = "Images" | "Audio and video";

export interface AiPage {
  slug: string;
  title: string;
  group: AiGroup;
  /** one plain sentence on why people want this */
  why: string;
  /** what actually happens to the file, for readers and answer engines alike */
  how: string;
  preset?: AiPreset;
  /** what the drop zone asks for */
  accepts: "image" | "audio" | "video";
}

const HOW = {
  cutout:
    "An AI segmentation model, ISNet, runs inside your browser and works out which pixels belong to the subject, down to hair and fur. The picture is never uploaded: the model is downloaded once, about 45 MB, and kept on your device for next time. The edges keep their softness, so the cutout sits naturally on any background.",
  white:
    "An AI segmentation model, ISNet, runs inside your browser to separate the subject from everything behind it, then fills the background with clean white and saves a JPG, the format ID photo and marketplace uploads expect. The picture is never uploaded; the model is downloaded once and kept on your device.",
  blur:
    "An AI segmentation model, ISNet, runs inside your browser to find the subject, then softens only the background, like the portrait mode of a phone camera. The subject stays sharp, and the picture is never uploaded.",
  audio:
    "RNNoise, a small neural network trained on thousands of hours of speech and noise, listens to the recording in 10 millisecond slices and keeps the voice while it removes hiss, hum, fans, traffic and keyboard clicks. It runs in your browser, so the recording never leaves your device. Formats the browser can't open, such as WMA, are cleaned on the server with FFmpeg's spectral denoiser instead, when the server is turned on.",
  video:
    "Only the sound is rebuilt: RNNoise, a small neural network trained on speech and noise, removes hiss, hum, wind and room noise from the audio track, while the picture is copied over untouched, so there is no loss of video quality and it takes about as long as playing the sound once. Everything runs in your browser.",
};

export const AI_PAGES: AiPage[] = [
  { slug: "remove-background", title: "Remove image background", group: "Images", accepts: "image", why: "Cut the subject out of a photo for a product listing, a profile picture, a slide or a sticker, with a transparent background.", how: HOW.cutout },
  { slug: "white-background", title: "Make a photo background white", group: "Images", accepts: "image", why: "Marketplaces, ID photos and online shops ask for products and people on plain white.", how: HOW.white, preset: { cutout: { background: "color", color: "#ffffff", format: "jpg" } } },
  { slug: "blur-background", title: "Blur a photo background", group: "Images", accepts: "image", why: "Blur a busy background so the person or product in front stands out, like a portrait photo.", how: HOW.blur, preset: { cutout: { background: "blur", format: "jpg" } } },
  { slug: "remove-audio-noise", title: "Remove background noise from audio", group: "Audio and video", accepts: "audio", why: "Clean hiss, hum, wind and room noise out of voice memos, podcasts, interviews and lectures.", how: HOW.audio },
  { slug: "remove-video-noise", title: "Remove background noise from video", group: "Audio and video", accepts: "video", why: "Make the voice in a video clear by removing wind, fans, traffic and hum, without touching the picture.", how: HOW.video },
];

export const aiPath = (p: AiPage | null) => (p ? `/ai/${p.slug}` : "/ai");
export const findAiPage = (slug: string) => AI_PAGES.find((p) => p.slug === slug) ?? null;

export function relatedAi(p: AiPage): AiPage[] {
  return [...AI_PAGES.filter((x) => x !== p && x.group === p.group), ...AI_PAGES.filter((x) => x.group !== p.group)];
}

export const AI_GROUPS: { title: AiGroup; pages: AiPage[] }[] = (["Images", "Audio and video"] as const).map((title) => ({
  title,
  pages: AI_PAGES.filter((p) => p.group === title),
}));
