// every video and audio editing tool, its public page and the words people search for it with

export type VideoToolId = "trim" | "crop" | "rotate" | "resize" | "colour" | "text" | "speed" | "audio" | "zoom" | "style" | "layers" | "motion";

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
  /** equaliser gains in dB, for the bass boost page */
  eq?: { low: number; mid: number; high: number };
}

export interface VideoPage {
  slug: string;
  tool: VideoToolId;
  group: VideoGroup;
  title: string;
  /** the title as a verb phrase for "how do i …?", when the title doesn't read as one */
  task?: string;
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
  { id: "zoom", verb: "Zoom" },
  { id: "style", verb: "Background and style" },
  { id: "layers", verb: "Overlays" },
  { id: "motion", verb: "Transitions and motion" },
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
    slug: "zoom-screen-recording",
    tool: "zoom",
    group: "Video",
    title: "Auto zoom for screen recordings",
    task: "add auto zoom to a screen recording",
    short: "Auto zoom",
    why: "Zoom in on where things happen in a screen recording, and follow the pointer, without editing every move by hand.",
    how: `Press Zoom on the action and the recording is scanned for the places where the pointer or the typing stays a while; each one gets a smooth zoom that follows it and eases out when it moves on. Add your own zooms with the Z key, set how close each goes, follow the action or hold one spot, and add motion blur and a glow, ring or spotlight on the action. ${LOCAL}`,
    accepts: "video",
    faq: [
      { q: "Does it need a special recorder?", a: "No. The action is found from the picture itself, so it works with recordings from any app: macOS, Windows, OBS, Loom or a phone." },
      { q: "Can I change a zoom it made?", a: "Yes. Every zoom is a bar on the timeline: drag it to move it, pull its ends to change its length, or delete it." },
    ],
  },
  {
    slug: "video-background",
    tool: "style",
    group: "Video",
    title: "Add a background to a video",
    short: "Video background",
    why: "Set a video on a gradient, a colour or your own picture, with padding, rounded corners and a shadow, like a polished product demo.",
    how: `Pick one of twelve gradients or twelve animated backgrounds, black, white, a blurred copy of the video or your own picture, then set the padding, the corner rounding and the shadow. Change the shape to 16:9, 9:16, 1:1 or 4:5 to fit the video on any platform. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Can I use my own wallpaper?", a: "Yes. Choose Your picture and pick any image; it fills the background behind the video." }],
  },
  {
    slug: "remove-silence",
    tool: "trim",
    group: "Video",
    title: "Remove silence from a video",
    short: "Remove silence",
    why: "Cut out the pauses in a talk, a tutorial or a podcast in one click.",
    how: `Find the pauses listens to the sound and marks every quiet stretch on the timeline. Set how quiet and how long a pause must be, then cut them all or speed them up four times so the video stays continuous. Each pause becomes its own clip, so you can bring one back by dragging its edge. ${LOCAL}`,
    accepts: "media",
    faq: [
      { q: "Will it cut words?", a: "A short margin of sound is kept on each side of a pause, so words aren't clipped. Raise Longer than if it cuts too much." },
      { q: "Does it work on audio files?", a: "Yes. Drop an MP3, WAV or any recording and the pauses are found the same way." },
    ],
  },
  {
    slug: "add-subtitles-to-video",
    tool: "text",
    group: "Video",
    title: "Add subtitles to a video",
    short: "Add subtitles",
    why: "Burn subtitles into a video from an SRT or WebVTT file, or type captions yourself.",
    how: `Import an .srt or .vtt file and each caption becomes a timed text on the timeline, in the style you pick. Edit the words, move a caption's bar to retime it, and export the captions again as SRT. ${LOCAL}`,
    accepts: "video",
    faq: [
      { q: "Are the subtitles burned in?", a: "Yes. They are drawn into the picture, so they show in every player and on every social network." },
      { q: "Can I write the captions myself?", a: "Yes. Add a text at the playhead, type it, and drag its bar on the timeline to set when it shows." },
    ],
  },
  {
    slug: "merge-videos",
    tool: "trim",
    group: "Video",
    title: "Merge videos",
    short: "Merge videos",
    why: "Join several videos into one, one after the other, right in your browser.",
    how: `Open the first video, then press Join and pick the videos to add: they are joined after it into one video, in the order you picked them. Then trim, cut and title the result on the timeline like any other video. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Do the videos need the same size?", a: "No. The second video is fitted into the frame of the first, so they play as one." }],
  },
  {
    slug: "add-image-to-video",
    tool: "layers",
    group: "Video",
    title: "Add an image or logo to a video",
    short: "Add image to video",
    why: "Put a logo, a sticker, a picture or a shape on a video, for the whole video or just a stretch of it.",
    how: `Add an image or a shape as an overlay, drag it on the picture to place it and pull its corner to resize it. Each overlay has its own opacity, blend mode and time on the timeline, and can fade, slide, pop or spin in and out. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Does a PNG logo keep its transparency?", a: "Yes. The see-through parts of a PNG or WebP logo stay see-through over the video." }],
  },
  {
    slug: "green-screen",
    tool: "colour",
    group: "Video",
    title: "Remove a green screen from a video",
    short: "Green screen",
    why: "Take out a green or blue backdrop and put a colour, a picture or a gradient behind the subject.",
    how: `Turn on Remove a colour, pick the backdrop's colour and set how strict the key is and how soft its edge. Show a colour behind the subject, or put a picture or a gradient in an overlay underneath to replace the scene. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Does it need a perfect green screen?", a: "Evenly lit backdrops key best. Raise the tolerance for uneven light and soften the edge to hide a fringe around hair." }],
  },
  {
    slug: "video-transitions",
    tool: "motion",
    group: "Video",
    title: "Add transitions to a video",
    short: "Video transitions",
    why: "Smooth the cuts between clips with a dip to black, a dip to white or a flash, and add a slow camera move.",
    how: `Split the video into clips on the timeline, then pick a transition and its length; it plays at every cut. A camera move slowly zooms and pans over the whole video, and the picture can fade in and out at the start and end. ${LOCAL}`,
    accepts: "video",
    faq: [{ q: "Can text and logos animate too?", a: "Yes. Texts and overlays can fade, slide, pop, spin or drop in and out on their own." }],
  },
  {
    slug: "video-to-gif",
    tool: "trim",
    group: "Video",
    title: "Make a GIF from a video",
    short: "Video to GIF",
    why: "Turn the best few seconds of a video into a GIF that plays anywhere, with captions, a crop or a filter if you like.",
    how: `Trim the part you want, crop or resize it, add text, then save. The editor is set to write a GIF; keep it short and small, since GIFs grow quickly. ${LOCAL}`,
    accepts: "video",
    preset: { format: "gif" },
    faq: [{ q: "Why is my GIF so big?", a: "A GIF stores every frame as a picture. Trim it to a few seconds and lower the resolution in Resize to keep it light." }],
  },
  {
    slug: "cut-audio",
    tool: "trim",
    group: "Audio",
    title: "Cut audio and MP3 files",
    short: "Cut audio",
    why: "Trim a song, a voice memo or a podcast to the part you need, for a ringtone, a clip or a quote.",
    how: "The waveform shows where the sound is, so silence and talking are easy to spot. Drag the handles, add a fade in or out, and save as MP3, M4A, AAC, WAV, FLAC, Opus or OGG. It all runs in your browser.",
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
    task: "cut parts out of the middle of a video",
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
    task: "make a video slow motion",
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
    task: "add filters and correct the colour of a video",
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
  {
    slug: "bass-boost",
    tool: "audio",
    group: "Audio",
    title: "Bass boost and equalise audio",
    short: "Bass boost and EQ",
    why: "Add punch to music, make a voice clearer or warm up a thin recording, in a video or a song.",
    how: `The equaliser opens with bass boost on. Pick another preset, such as Voice, Bright, Warm or Phone, or set bass, voice and treble yourself. The sound changes when you save. ${LOCAL}`,
    accepts: "media",
    preset: { eq: { low: 7, mid: 0, high: -1 } },
    faq: [{ q: "Does it change the volume too?", a: "Only the bands you raise get louder. Use Volume in the same panel if the whole thing needs to be louder or quieter." }],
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
