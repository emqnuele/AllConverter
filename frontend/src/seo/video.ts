// every video and audio editing tool, its public page and the words people search for it with

export type VideoToolId = "trim" | "crop" | "rotate" | "resize" | "colour" | "text" | "speed" | "audio";

export type VideoGroup = "Video" | "Audio";

export interface VideoFaq {
  q: string;
  a: string;
}

export interface VideoPreset {
  mute?: boolean;
  /** output container chosen up front, such as mp3 for extracting the sound */
  format?: string;
  fade?: boolean;
  speed?: number;
  /** width over height of a canvas the picture is placed on */
  aspect?: number;
}

export interface VideoPage {
  slug: string;
  tool: VideoToolId;
  group: VideoGroup;
  title: string;
  short: string;
  why: string;
  how: string;
  accepts: "video" | "audio" | "media";
  preset?: VideoPreset;
  faq: VideoFaq[];
}

export const VIDEO_TOOLS: { id: VideoToolId; verb: string }[] = [
  { id: "trim", verb: "Trim" },
  { id: "crop", verb: "Crop" },
  { id: "rotate", verb: "Rotate and flip" },
  { id: "resize", verb: "Resize" },
  { id: "colour", verb: "Colour and filters" },
  { id: "text", verb: "Add text" },
  { id: "speed", verb: "Speed" },
  { id: "audio", verb: "Sound" },
];

const LOCAL =
  "Everything runs in your browser with the device's own hardware video encoder, so the file is never uploaded, and long videos are written straight to disk instead of memory.";

export const VIDEO_PAGES: VideoPage[] = [
  {
    slug: "trim-video",
    tool: "trim",
    group: "Video",
    title: "Trim video",
    short: "Trim video",
    why: "Cut the start and end off a video to keep only the part you want.",
    how: `Drag the handles on the timeline, or type the start and end times, and play the selection to check it. ${LOCAL}`,
    accepts: "video",
    faq: [
      { q: "Is there a length or size limit?", a: "No fixed limit. The video is read from your disk as it plays and the result is streamed back to disk, so even hour-long recordings work." },
      { q: "Does trimming lower the quality?", a: "The kept part is re-encoded at high quality by your device's hardware encoder, which keeps the cut exact to the frame. The difference is not visible at normal viewing." },
    ],
  },
  {
    slug: "cut-audio",
    tool: "trim",
    group: "Audio",
    title: "Cut audio and MP3 files",
    short: "Cut audio",
    why: "Trim a song, a voice memo or a podcast to the part you need, for a ringtone, a clip or a quote.",
    how: "The waveform shows where the sound is, so silence and talking are easy to spot. Drag the handles, add a fade in or out, and save as MP3, M4A, WAV, FLAC or Opus. It all runs in your browser.",
    accepts: "audio",
    faq: [
      { q: "Can I make a ringtone?", a: "Yes. Cut up to 30 seconds, add a short fade out and save as M4A for iPhone or MP3 for Android." },
      { q: "Which formats can I cut?", a: "MP3, WAV, M4A, AAC, FLAC, OGG and Opus, and the sound of MP4, MOV, MKV and WebM videos." },
    ],
  },
  {
    slug: "crop-video",
    tool: "crop",
    group: "Video",
    title: "Crop video",
    short: "Crop video",
    why: "Cut away black bars or reframe a video to square, vertical 9:16 or widescreen.",
    how: `Drag the frame over the video or pick a ratio such as 1:1 for posts or 9:16 for stories and shorts. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Can I turn a landscape video into a vertical one?", a: "Yes. Pick 9:16 and move the frame to the part of the picture you want to keep." }],
  },
  {
    slug: "rotate-video",
    tool: "rotate",
    group: "Video",
    title: "Rotate video",
    short: "Rotate video",
    why: "Fix videos recorded sideways or upside down, or mirror a front camera recording.",
    how: `Turn the video by quarter turns or flip it, and the preview shows the result straight away. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Will the rotation stick in every player?", a: "Yes. The frames themselves are turned, not just a flag in the file that some players ignore." }],
  },
  {
    slug: "resize-video",
    tool: "resize",
    group: "Video",
    title: "Resize video",
    short: "Resize video",
    why: "Make a video smaller in pixels, to 1080p, 720p or 480p, so it uploads and plays faster.",
    how: `Pick a height and the width follows the video's proportions. Lower resolutions make much smaller files. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Should I resize or compress?", a: "Both make the file smaller. Resizing lowers the number of pixels; compressing keeps the size but stores it more efficiently. For the smallest file, use both." }],
  },
  {
    slug: "cut-video",
    tool: "trim",
    group: "Video",
    title: "Cut video: remove parts from the middle",
    short: "Cut video",
    why: "Take out the boring bits, mistakes or ads from anywhere in a video and join the rest seamlessly.",
    how: `Play to the moment and press S to split, select the part you don't want and press Delete. Repeat as often as you like; the preview skips the removed parts so you hear and see the result before saving. ${LOCAL}`,
    accepts: "video",
    faq: [
      { q: "How many parts can I remove?", a: "As many as you need. Every split adds a clip on the timeline, and any clip can be deleted or trimmed by dragging its edges." },
      { q: "Is there a jump in the sound where I cut?", a: "The cuts are exact to the frame and the sound is cut at the same moments, so picture and sound stay in sync." },
    ],
  },
  {
    slug: "add-text-to-video",
    tool: "text",
    group: "Video",
    title: "Add text to video",
    short: "Add text to video",
    why: "Put titles, captions, labels or a call to action on a video, shown exactly when you want.",
    how: `Click the video to place a text, type it, then choose its font, colour, outline and box. Its bar on the timeline sets when it appears and disappears; drag it or its edges. Texts fade in and out gently. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Is the text burned into the video?", a: "Yes. It becomes part of the picture, so it shows in every player and on every platform, without a separate subtitle file." }],
  },
  {
    slug: "speed-up-video",
    tool: "speed",
    group: "Video",
    title: "Speed up video",
    short: "Speed up video",
    why: "Make a long recording, a tutorial or a timelapse play faster, from 1.25× up to 8×.",
    how: `Pick a speed and preview it straight away. The picture and the sound speed up together and the result stays smooth. ${LOCAL}`,
    accepts: "video",
    preset: { speed: 2 },
    faq: [{ q: "What happens to the sound?", a: "It is sped up with the picture, so it stays in sync; it sounds higher, like a fast-forwarded tape. Mute it for a silent timelapse." }],
  },
  {
    slug: "slow-motion-video",
    tool: "speed",
    group: "Video",
    title: "Slow motion video",
    short: "Slow motion",
    why: "Slow a video down to half or a quarter speed to show a moment in detail.",
    how: `Choose 0.5× or 0.25× and play the preview. Videos shot at 60 or 120 frames per second give the smoothest slow motion. ${LOCAL}`,
    accepts: "video",
    preset: { speed: 0.5 },
    faq: [{ q: "Why does my slow motion look choppy?", a: "A video shot at 30 frames per second only has 15 different pictures per second at half speed. Recording at a higher frame rate gives smoother slow motion." }],
  },
  {
    slug: "video-filters",
    tool: "colour",
    group: "Video",
    title: "Video filters and colour correction",
    short: "Video filters",
    why: "Fix a dull or dark video, or give it a look such as Film, Cinematic, Golden or Noir.",
    how: `Start from a look and fine tune brightness, contrast, saturation, warmth, hue, fade and vignette while the video plays. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Does the saved video look like the preview?", a: "Yes. The preview and the saved file are drawn by the same code, frame by frame." }],
  },
  {
    slug: "vertical-video",
    tool: "crop",
    group: "Video",
    title: "Make a video vertical for Reels, TikTok and Shorts",
    short: "Vertical video",
    why: "Turn a landscape video into 9:16 for stories, Reels, TikTok and Shorts, without cutting anything off.",
    how: `The whole video is placed on a vertical canvas over a blurred copy of itself, or over black or white. Or crop to 9:16 and choose which part to keep. ${LOCAL}`,
    accepts: "video",
    preset: { aspect: 9 / 16 },
    faq: [{ q: "Crop or fit?", a: "Fitting keeps the whole picture with a blurred background above and below. Cropping fills the screen but keeps only a vertical slice of the picture." }],
  },
  {
    slug: "mute-video",
    tool: "audio",
    group: "Video",
    title: "Mute video",
    short: "Mute video",
    why: "Remove the sound from a video before you share it.",
    how: "The sound track is dropped and the picture is copied as it is, without re-encoding when nothing else changes, so it takes seconds even for long videos.",
    accepts: "video",
    preset: { mute: true },
    faq: [{ q: "Is the picture re-encoded?", a: "Not when muting is the only change: the frames are copied over byte for byte." }],
  },
  {
    slug: "extract-audio",
    tool: "audio",
    group: "Video",
    title: "Extract audio from video",
    short: "Extract audio",
    why: "Save the sound of a video as an MP3 or another audio file, optionally only a part of it.",
    how: "Choose the audio format, trim to the part you need if you like, and save. The picture is dropped and only the sound is encoded, all in your browser.",
    accepts: "video",
    preset: { format: "mp3" },
    faq: [{ q: "Which audio formats can I save?", a: "MP3, M4A, AAC, WAV, FLAC, Opus and OGG." }],
  },
  {
    slug: "change-volume",
    tool: "audio",
    group: "Audio",
    title: "Change the volume of audio and video",
    short: "Change volume",
    why: "Make a quiet recording louder or a loud one softer, without an audio editor.",
    how: "Raise or lower the volume in decibels while you listen to the preview. Peaks are softly limited, so a louder file does not crackle.",
    accepts: "media",
    faq: [{ q: "Will it distort if I make it much louder?", a: "A soft limiter rounds off the peaks that would clip, so loud passages stay clean. Very large boosts also raise the background noise, which the AI noise remover can clean up." }],
  },
  {
    slug: "fade-audio",
    tool: "audio",
    group: "Audio",
    title: "Add fade in and fade out to audio",
    short: "Fade audio",
    why: "Start and end a song or a clip gently instead of with an abrupt cut.",
    how: "Choose how long the fade in and fade out last, and the volume ramps smoothly over that time. Combine it with trimming to make a clean clip or ringtone.",
    accepts: "media",
    preset: { fade: true },
    faq: [{ q: "How long should a fade be?", a: "One to three seconds suits most music; half a second is enough to soften a cut in speech." }],
  },
];

export const videoPath = (p: VideoPage | null) => (p ? `/video/${p.slug}` : "/video");
export const findVideoPage = (slug: string) => VIDEO_PAGES.find((p) => p.slug === slug) ?? null;

export const VIDEO_GROUPS: { title: VideoGroup; pages: VideoPage[] }[] = (["Video", "Audio"] as VideoGroup[]).map((title) => ({
  title,
  pages: VIDEO_PAGES.filter((p) => p.group === title),
}));

export function relatedVideo(p: VideoPage, limit = 8): VideoPage[] {
  const same = VIDEO_PAGES.filter((o) => o.group === p.group && o !== p);
  const rest = VIDEO_PAGES.filter((o) => o.group !== p.group);
  return [...same, ...rest].slice(0, limit);
}
