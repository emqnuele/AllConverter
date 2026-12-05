// every public AI tool page and the words people search for it with; read by the app and by the prerenderer
import type { AiPreset } from "../engine/types";

export type AiGroup = "Images" | "Audio and video";

export interface AiFaq {
  q: string;
  a: string;
}

export interface AiPage {
  slug: string;
  /** the page title, as people search for it */
  title: string;
  /** a shorter name for link lists */
  short: string;
  group: AiGroup;
  /** one plain sentence on why people want this */
  why: string;
  /** what actually happens to the file, for readers and answer engines alike */
  how: string;
  preset?: AiPreset;
  /** what the drop zone asks for */
  accepts: "image" | "audio" | "video";
  /** questions particular to this page, asked before the shared ones */
  faq: AiFaq[];
}

const MODEL =
  "An AI segmentation model, ISNet, runs inside your browser and works out which pixels belong to the subject, down to strands of hair and fur. The picture is never uploaded: the model, about 45 MB, is downloaded from this site once and kept on your device for next time.";
const RNNOISE =
  "RNNoise, a small neural network trained on thousands of hours of speech and noise, listens in 10 millisecond slices and keeps the voice while it removes the rest.";

const CUTOUT_FAQ: Record<string, AiFaq> = {
  subjects: {
    q: "What kind of photos does it work on?",
    a: "People, pets, products, cars, plants and most objects with a clear subject. It finds the subject on its own, without you marking anything. Photos where the subject blends into a background of the same colour are the hardest, and may keep a soft edge.",
  },
  quality: {
    q: "Is the result as large as my photo?",
    a: "Yes. The cutout is saved at the full size of the original, with soft edges kept where hair or fur meets the background. Nothing is downscaled unless the photo is above 40 megapixels.",
  },
  batch: {
    q: "Can I remove the background from many photos at once?",
    a: "Yes. Drop as many photos as you like; they are processed one after another, and you can save them one by one or all together as a ZIP.",
  },
  formats: {
    q: "Which formats can I use?",
    a: "JPG, PNG, WebP, AVIF, HEIC from iPhones, TIFF, BMP and GIF go in. The result is a PNG or WebP when the background is transparent, or a JPG when it is filled.",
  },
};

const DENOISE_FAQ: Record<string, AiFaq> = {
  music: {
    q: "Will it remove music too?",
    a: "Mostly, yes. The network is trained to keep speech, so music, singing in the background and other non-speech sounds are treated as noise. It is made for voice recordings, not for cleaning up songs.",
  },
  kinds: {
    q: "What kinds of noise does it remove?",
    a: "Steady and changing noise alike: hiss, hum, fans, air conditioning, traffic, wind, keyboard clicks, rain and room echo between words. Choose Strong for loud noise, Light to keep some of the room's sound.",
  },
  formats: {
    q: "Which formats can I use?",
    a: "MP3, WAV, M4A, AAC, FLAC, OGG and Opus for audio, MP4, MOV, MKV and WebM for video, all cleaned in your browser. WMA, AIFF, AMR and AVI are cleaned on the server when it is turned on. The result keeps the original format where possible.",
  },
  video: {
    q: "Does the video lose quality?",
    a: "No. Only the sound track is rebuilt. The picture is copied over exactly as it was, so it keeps its quality and the cleanup takes about as long as decoding the sound once.",
  },
  sync: {
    q: "Will the sound stay in sync with the picture?",
    a: "Yes. The noise filter answers a few milliseconds late, and that delay is trimmed off, so lips and voice line up exactly as in the original.",
  },
};

export const AI_PAGES: AiPage[] = [
  {
    slug: "remove-background",
    title: "Remove image background",
    short: "Remove background",
    group: "Images",
    accepts: "image",
    why: "Cut the subject out of a photo for a product listing, a profile picture, a slide or a sticker, with a transparent background.",
    how: `${MODEL} The edges keep their softness, so the cutout sits naturally on any background, and it is saved as a PNG with transparency.`,
    faq: [CUTOUT_FAQ.subjects!, CUTOUT_FAQ.quality!, CUTOUT_FAQ.formats!],
  },
  {
    slug: "transparent-background",
    title: "Make a background transparent",
    short: "Transparent background",
    group: "Images",
    accepts: "image",
    why: "Turn a photo into a PNG with a see-through background, trimmed to the subject, ready to place on a website, a design or a document.",
    how: `${MODEL} The background is made fully transparent and the empty margin around the subject is trimmed, so the PNG is no larger than the subject itself.`,
    preset: { cutout: { background: "transparent", format: "png", crop: true } },
    faq: [
      { q: "What is the difference from removing the background?", a: "It is the same cutout, already cropped to the subject. Turn Crop to subject off to keep the original canvas size." },
      CUTOUT_FAQ.formats!,
      CUTOUT_FAQ.batch!,
    ],
  },
  {
    slug: "white-background",
    title: "Make a photo background white",
    short: "White background",
    group: "Images",
    accepts: "image",
    why: "Marketplaces, ID photos and online shops ask for products and people on plain white.",
    how: `${MODEL} The background is then filled with clean white and the photo is saved as a JPG, the format marketplace and form uploads expect.`,
    preset: { cutout: { background: "color", color: "#ffffff", format: "jpg" } },
    faq: [
      { q: "Is it good enough for Amazon, eBay or Etsy listings?", a: "Marketplaces ask for a pure white background, and that is what you get: the background is filled with pure white, with no grey shadow or gradient left. Check the main image rules of your marketplace for the size and the share of the frame the product should fill." },
      { q: "Can I use it for an ID or passport photo?", a: "It gives you the plain white background those photos need. Official photos also have rules on size, head position and lighting, so crop the photo to the size your office asks for afterwards." },
      CUTOUT_FAQ.batch!,
    ],
  },
  {
    slug: "change-background-color",
    title: "Change photo background color",
    short: "Change background color",
    group: "Images",
    accepts: "image",
    why: "Put a person or product on a colour that matches your brand, your slides or your profile.",
    how: `${MODEL} The background is replaced with the colour you pick, from the swatches or any colour at all, and the soft edges of the subject blend into it.`,
    preset: { cutout: { background: "color", color: "#d9e8ff", format: "jpg" } },
    faq: [
      { q: "Can I pick any colour?", a: "Yes. Choose one of the swatches, or open the colour picker for any colour. Changing it after the run sends the photos back to the queue, so trying another colour takes a click." },
      CUTOUT_FAQ.subjects!,
      CUTOUT_FAQ.batch!,
    ],
  },
  {
    slug: "blur-background",
    title: "Blur a photo background",
    short: "Blur background",
    group: "Images",
    accepts: "image",
    why: "Blur a busy background so the person or product in front stands out, like a portrait photo.",
    how: `${MODEL} Only the background is softened, like the portrait mode of a phone camera, and the subject is blurred out of it first, so no halo forms around the edges.`,
    preset: { cutout: { background: "blur", format: "jpg" } },
    faq: [
      { q: "How is this different from a blur filter?", a: "A filter blurs the whole photo. Here the AI finds the subject first, keeps it sharp, and blurs only what is behind it, the way a camera with a wide aperture would." },
      CUTOUT_FAQ.subjects!,
      CUTOUT_FAQ.quality!,
    ],
  },
  {
    slug: "remove-audio-noise",
    title: "Remove background noise from audio",
    short: "Remove noise from audio",
    group: "Audio and video",
    accepts: "audio",
    why: "Clean hiss, hum, wind and room noise out of voice memos, podcasts, interviews and lectures.",
    how: `${RNNOISE} Hiss, hum, fans, traffic and keyboard clicks fade out between and under the words. It runs in your browser, so the recording never leaves your device. Formats the browser can't open, such as WMA, are cleaned on the server with FFmpeg's spectral denoiser instead, when the server is turned on.`,
    faq: [DENOISE_FAQ.kinds!, DENOISE_FAQ.music!, DENOISE_FAQ.formats!],
  },
  {
    slug: "remove-video-noise",
    title: "Remove background noise from video",
    short: "Remove noise from video",
    group: "Audio and video",
    accepts: "video",
    why: "Make the voice in a video clear by removing wind, fans, traffic and hum, without touching the picture.",
    how: `Only the sound is rebuilt. ${RNNOISE} The picture is copied over untouched, so there is no loss of video quality, and everything runs in your browser.`,
    faq: [DENOISE_FAQ.video!, DENOISE_FAQ.sync!, DENOISE_FAQ.formats!],
  },
  {
    slug: "remove-wind-noise",
    title: "Remove wind noise from video and audio",
    short: "Remove wind noise",
    group: "Audio and video",
    accepts: "video",
    why: "Rescue outdoor clips and interviews where wind rumbles over the microphone and drowns out the voice.",
    how: `${RNNOISE} Wind is loud and uneven, so this page starts at the strongest setting, which leaves near silence between words. For video only the sound is rebuilt and the picture is copied untouched.`,
    preset: { denoise: { strength: "strong" } },
    faq: [
      { q: "Can it fix any wind noise?", a: "It removes most wind rumble and gusts around a voice. When the wind is so loud that it clips the microphone, the voice itself is damaged in the recording, and what is left can be cleaner but not restored." },
      DENOISE_FAQ.video!,
      DENOISE_FAQ.music!,
    ],
  },
  {
    slug: "clean-up-voice-recording",
    title: "Clean up a voice recording",
    short: "Clean up voice recordings",
    group: "Audio and video",
    accepts: "audio",
    why: "Make voice memos, voice notes, podcast takes and recorded calls sound clearer, as if recorded in a quieter room.",
    how: `${RNNOISE} This page starts at a light setting that keeps a little of the room, so the voice sounds natural rather than processed; choose Strong for a noisy place. Everything runs in your browser.`,
    preset: { denoise: { strength: "light" } },
    faq: [
      { q: "Will my voice sound robotic?", a: "Light and Balanced mix a little of the original back in, which keeps the voice natural. Strong removes the most and can make breaths and quiet word endings softer, so use it only when the noise is loud." },
      DENOISE_FAQ.kinds!,
      DENOISE_FAQ.formats!,
    ],
  },
];

export const aiPath = (p: AiPage | null) => (p ? `/ai/${p.slug}` : "/ai");
export const findAiPage = (slug: string) => AI_PAGES.find((p) => p.slug === slug) ?? null;
export const aiPage = (slug: string) => findAiPage(slug)!;

export function relatedAi(p: AiPage, limit = 8): AiPage[] {
  return [...AI_PAGES.filter((x) => x !== p && x.group === p.group), ...AI_PAGES.filter((x) => x.group !== p.group)].slice(0, limit);
}

/** AI tools worth suggesting from a converter or compressor page about the same kind of file. */
export function aiFor(category: string): AiPage[] {
  if (category === "image") return ["remove-background", "white-background", "blur-background"].map(aiPage);
  if (category === "video") return ["remove-video-noise", "remove-wind-noise"].map(aiPage);
  if (category === "audio") return ["remove-audio-noise", "clean-up-voice-recording"].map(aiPage);
  return [];
}

export const AI_GROUPS: { title: AiGroup; pages: AiPage[] }[] = (["Images", "Audio and video"] as const).map((title) => ({
  title,
  pages: AI_PAGES.filter((p) => p.group === title),
}));
