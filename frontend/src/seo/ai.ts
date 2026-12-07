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
  "An AI segmentation model runs inside your browser and works out which pixels belong to the subject, down to strands of hair and fur. The picture is never uploaded. Fast uses ISNet, about 44 MB; High quality uses BiRefNet, about 100 MB, which is sharper on hair, glass and busy scenes. Either is downloaded from this site once and kept on your device for next time.";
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
  models: {
    q: "Should I pick Fast or High quality?",
    a: "Fast suits most photos and works on any device. High quality uses a larger model that follows hair, fur, glass and cluttered backgrounds more closely; it downloads about 100 MB once and runs on your graphics card when the browser allows it. It needs a lot of memory, so on phones Fast is the better choice.",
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

const ESRGAN_HOW =
  "Real-ESRGAN, a network trained to restore photos, redraws the picture at four times its width and height, inventing believable detail for edges, hair, text and texture instead of stretching the pixels. It runs in your browser, on the graphics card when the browser allows it, in tiles, so large pictures fit in memory. The model is about 5 MB, downloaded once.";
const PRIVACY_HOW =
  "YuNet, a small face detector from the OpenCV project, and its licence plate sibling find every face and number plate, and each one is blurred, pixelated or covered with a box. Large photos are searched in overlapping tiles too, so small faces in a crowd are found. Everything runs in your browser; the photo is never uploaded.";
const WHISPER_HOW =
  "Whisper, OpenAI's speech recognition model, listens to the recording in 30 second windows and writes what is said with the time of each line. It runs in your browser, so the recording never leaves your device. Fast uses Whisper tiny, about 40 MB; Accurate uses Whisper base, about 80 MB. Either is downloaded from this site once and kept for next time.";

const PRIVACY_FAQ: Record<string, AiFaq> = {
  miss: {
    q: "Can it miss a face?",
    a: "It can, on faces seen from behind, very small or mostly covered. Open the result to check it before you share it. Box covers the most, if you need certainty, and running the photo again with a different crop can catch what was missed.",
  },
  undo: {
    q: "Can the blur be reversed?",
    a: "No. Each area is shrunk to a few pixels before it is blurred, so the detail is gone from the file, not hidden behind a filter. The original photo on your device is left untouched.",
  },
};

const WHISPER_FAQ: Record<string, AiFaq> = {
  languages: {
    q: "Which languages does it understand?",
    a: "Around a hundred, from English, Spanish, German, French, Italian and Portuguese to Chinese, Japanese, Hindi and Arabic. It detects the language on its own; pick it from the list when the recording starts with music or another language. Accuracy is best for widely spoken languages.",
  },
  formats: {
    q: "Which files can I use?",
    a: "MP3, WAV, M4A, AAC, FLAC, OGG and Opus recordings, and MP4, MOV, MKV and WebM videos. The result is an SRT or VTT subtitle file, with a time for every line, or plain text.",
  },
  speed: {
    q: "How long does it take?",
    a: "On a recent laptop Fast transcribes a minute of speech in a few seconds, and Accurate takes about twice as long. Phones are slower. Long recordings are fine: they are processed window by window, and you can keep working in another tab.",
  },
};

export const AI_PAGES: AiPage[] = [
  {
    slug: "remove-background",
    title: "Remove background from image",
    short: "Remove background",
    group: "Images",
    accepts: "image",
    why: "A free background remover: cut the subject out of any photo for a product listing, a profile picture, a slide or a sticker, and get a transparent PNG.",
    how: `${MODEL} The edges keep their softness, so the cutout sits naturally on any background, and it is saved as a PNG with transparency.`,
    faq: [
      CUTOUT_FAQ.subjects!,
      { q: "How do I make the background transparent?", a: "That is what this page does by default: the background is removed and the result is a PNG whose background is see-through. Turn on Crop to subject to trim the empty margin, or pick WebP for a smaller transparent file." },
      CUTOUT_FAQ.models!,
      CUTOUT_FAQ.quality!,
      CUTOUT_FAQ.formats!,
    ],
  },
  {
    slug: "white-background",
    title: "Make background white",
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
    title: "Change background color",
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
    title: "Blur background",
    short: "Blur background",
    group: "Images",
    accepts: "image",
    why: "Blur the background of a photo so the person or product in front stands out, like a portrait shot.",
    how: `${MODEL} Only the background is softened, like the portrait mode of a phone camera, and the subject is blurred out of it first, so no halo forms around the edges.`,
    preset: { cutout: { background: "blur", format: "jpg" } },
    faq: [
      { q: "How is this different from a blur filter?", a: "A filter blurs the whole photo. Here the AI finds the subject first, keeps it sharp, and blurs only what is behind it, the way a camera with a wide aperture would." },
      CUTOUT_FAQ.subjects!,
      CUTOUT_FAQ.quality!,
    ],
  },
  {
    slug: "upscale-image",
    title: "Upscale image with AI",
    short: "Upscale image",
    group: "Images",
    accepts: "image",
    why: "Make a small or old photo, a screenshot or a logo four times larger and sharper, for printing, a wallpaper or a product page.",
    how: ESRGAN_HOW,
    preset: { tool: "upscale" },
    faq: [
      { q: "How large can the result be?", a: "Up to 40 megapixels, so a picture up to about 2.5 megapixels can be made 4x larger, and up to 10 megapixels 2x larger. For larger photos, choose 2x or resize first." },
      { q: "Does it work on faces and old photos?", a: "It sharpens and cleans up most photos, including compression blocks and mild blur. It does not reconstruct a face it cannot see, so a tiny, very blurry face becomes cleaner but not a portrait." },
      { q: "Is transparency kept?", a: "Yes. A PNG or WebP with a transparent background keeps it at the new size; a JPG result is saved as PNG instead when the picture has transparency." },
    ],
  },
  {
    slug: "blur-faces",
    title: "Blur faces in photos",
    short: "Blur faces",
    group: "Images",
    accepts: "image",
    why: "Hide the faces of bystanders, children or witnesses before you post a photo or send it on, without editing each face by hand.",
    how: PRIVACY_HOW,
    preset: { tool: "blur", blur: { faces: true, plates: false } },
    faq: [PRIVACY_FAQ.miss!, PRIVACY_FAQ.undo!, { q: "Can I blur faces in a video too?", a: "Yes. Drop an MP4, MOV, MKV or WebM video: every frame is searched, and a face found in one frame stays covered for the next two, so it doesn't flash into view when the detector misses it for a moment." }],
  },
  {
    slug: "blur-license-plates",
    title: "Blur license plates",
    short: "Blur license plates",
    group: "Images",
    accepts: "image",
    why: "Hide number plates in photos of cars, streets and accidents before you sell a car online, post a dashcam clip or share a street photo.",
    how: PRIVACY_HOW,
    preset: { tool: "blur", blur: { faces: false, plates: true } },
    faq: [
      { q: "Which plates does it find?", a: "Plates seen from the front or back, from most countries, including tilted ones. Plates that are tiny, far away or seen almost side on can be missed, so check the result before you share it." },
      PRIVACY_FAQ.undo!,
    ],
  },
  {
    slug: "blur-faces-in-video",
    title: "Blur faces in video",
    short: "Blur faces in video",
    group: "Audio and video",
    accepts: "video",
    why: "Anonymise people in a clip, a dashcam recording or a street interview before you post it, without a video editor.",
    how: `${PRIVACY_HOW} In a video every frame is searched, and a face or plate found in one frame stays covered for the next two, so it doesn't flash into view. The sound is kept as it was.`,
    preset: { tool: "blur" },
    faq: [PRIVACY_FAQ.miss!, { q: "Will the video lose quality?", a: "The picture is re-encoded once at high quality, at the original size and frame rate. The sound is copied as it is." }],
  },
  {
    slug: "remove-background-noise",
    title: "Remove background noise from audio",
    short: "Remove background noise",
    group: "Audio and video",
    accepts: "audio",
    why: "Clean hiss, hum, wind and room noise out of voice memos, podcasts, interviews and lectures.",
    how: `${RNNOISE} Hiss, hum, fans, traffic and keyboard clicks fade out between and under the words. It runs in your browser, so the recording never leaves your device. Formats the browser can't open, such as WMA, are cleaned on the server with FFmpeg's spectral denoiser instead, when the server is turned on.`,
    faq: [DENOISE_FAQ.kinds!, DENOISE_FAQ.music!, DENOISE_FAQ.formats!],
  },
  {
    slug: "remove-noise-from-video",
    title: "Remove noise from video",
    short: "Remove noise from video",
    group: "Audio and video",
    accepts: "video",
    why: "Make the voice in a video clear by removing wind, fans, traffic and hum, without touching the picture.",
    how: `Only the sound is rebuilt. ${RNNOISE} The picture is copied over untouched, so there is no loss of video quality, and everything runs in your browser.`,
    faq: [DENOISE_FAQ.video!, DENOISE_FAQ.sync!, DENOISE_FAQ.formats!],
  },
  {
    slug: "remove-wind-noise",
    title: "Remove wind noise",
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
    slug: "clean-up-audio",
    title: "Clean up audio",
    short: "Clean up audio",
    group: "Audio and video",
    accepts: "audio",
    why: "Make voice memos, podcast takes, interviews and recorded calls sound clearer, as if they were recorded in a quieter room.",
    how: `${RNNOISE} This page starts at a light setting that keeps a little of the room, so the voice sounds natural rather than processed; choose Strong for a noisy place. Everything runs in your browser.`,
    preset: { denoise: { strength: "light" } },
    faq: [
      { q: "Will my voice sound robotic?", a: "Light and Balanced mix a little of the original back in, which keeps the voice natural. Strong removes the most and can make breaths and quiet word endings softer, so use it only when the noise is loud." },
      DENOISE_FAQ.kinds!,
      DENOISE_FAQ.formats!,
    ],
  },
  {
    slug: "transcribe-audio",
    title: "Transcribe audio to text",
    short: "Transcribe audio",
    group: "Audio and video",
    accepts: "audio",
    why: "Turn interviews, lectures, voice memos and meetings into text you can search, quote and edit, without uploading the recording.",
    how: WHISPER_HOW,
    preset: { tool: "transcribe", transcribe: { format: "txt" } },
    faq: [WHISPER_FAQ.languages!, WHISPER_FAQ.speed!, WHISPER_FAQ.formats!],
  },
  {
    slug: "generate-subtitles",
    title: "Generate subtitles from video",
    short: "Generate subtitles",
    group: "Audio and video",
    accepts: "video",
    why: "Make SRT or VTT subtitles for a video automatically, ready for YouTube, a video player or the video editor.",
    how: `${WHISPER_HOW} Each line is timed to the speech, so the subtitles can go straight into a player, YouTube or the video editor, where they can be restyled and burnt into the picture.`,
    preset: { tool: "transcribe", transcribe: { format: "srt" } },
    faq: [
      { q: "Can I put the subtitles into the video?", a: "Yes. Open the video in the video editor and choose Generate captions in the Text panel: the lines appear on the timeline, where you can fix words, change the style and save the video with the captions burnt in." },
      { q: "Can it translate the subtitles?", a: "Whisper can write English for speech in any language: turn on Into English. To translate into other languages, open the subtitle file in the subtitle tool, which translates on your device too." },
      WHISPER_FAQ.languages!,
      WHISPER_FAQ.speed!,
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
  if (category === "image") return ["remove-background", "upscale-image", "blur-faces"].map(aiPage);
  if (category === "video") return ["generate-subtitles", "remove-noise-from-video", "blur-faces-in-video"].map(aiPage);
  if (category === "audio") return ["transcribe-audio", "remove-background-noise", "clean-up-audio"].map(aiPage);
  return [];
}

export const AI_GROUPS: { title: AiGroup; pages: AiPage[] }[] = (["Images", "Audio and video"] as const).map((title) => ({
  title,
  pages: AI_PAGES.filter((p) => p.group === title),
}));
