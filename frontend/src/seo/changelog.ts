// what changed and when, newest first; the what's new page, its feed and the sitemap all read this

export interface Release {
  /** yyyy-mm-dd */
  date: string;
  title: string;
  items: string[];
}

export const CHANGELOG: Release[] = [
  {
    date: "2026-12-07",
    title: "Mockup studio, more formats and safer servers",
    items: [
      "Mockup generator: put screenshots and screen recordings on 3D iPhone, iPad, MacBook, Pro Display and Apple Watch models, tilt them, pick a backdrop and save an image or a video.",
      "Mockup templates: App Store screenshots, a Product Hunt gallery, a website hero, an Instagram carousel and a launch post, filled with your own screenshots.",
      "App Store and Google Play sets: drop up to 10 screenshots, edit each headline, give every slide the same style in one tap and save a numbered ZIP at the store's exact pixel size.",
      "65 new conversion pages, among them GIF to MP4, WebP to GIF, HEIC to PDF, EPUB to PDF, MOV to MP3, JSON to YAML and SRT to VTT.",
      "New formats: YAML, SRT and WebVTT subtitles on your device, and HEIC, JPEG 2000, TGA and QOI images on the server. GIFs can now become MP4 and WebM videos.",
      "The image editor, the video editor and the mockup studio keep your project in your browser, so a reload or a closed tab no longer loses your work.",
      "Cancelling a file that is converting on the server now stops it right away instead of letting it finish.",
      "The server shares its work fairly: a visitor can run a few conversions at once, and a busy or full server asks your browser to wait and try again instead of failing.",
      "Privacy policy, terms of use and a credits page for the 3D models, AI models and libraries the site is built on.",
    ],
  },
  {
    date: "2026-12-06",
    title: "Image and video editors",
    items: [
      "Image editor with layers, blend modes, curves, levels, retouch brushes, liquify, magic wand, text, shapes and watermarks, for one photo or a whole batch.",
      "Video and audio editor with a multi-track timeline, text and image overlays, transitions, green screen, speed, smart zoom for screen recordings and SRT or WebVTT captions.",
      "New PDF tools, a directory of every tool and a command palette on Ctrl+K or ⌘K.",
    ],
  },
  {
    date: "2026-12-05",
    title: "PDF studio and AI tools",
    items: [
      "PDF studio: merge, split, organize, edit, sign, redact, fill, watermark, crop, compress and more, chained on one document with undo.",
      "Background removal and noise removal with AI models that run in your browser.",
      "Large files are uploaded in pieces, so files up to 1 GB reach the server.",
    ],
  },
  {
    date: "2026-12-04",
    title: "Conversions on your device",
    items: [
      "Most conversions now run in your browser with WebAssembly and your device's media encoders, so files are never uploaded.",
      "Compression for images, PDFs, video, audio and Office files, by quality or to an exact size.",
      "One page for each popular conversion and compression task.",
    ],
  },
  {
    date: "2026-03-02",
    title: "A new AllConverter",
    items: ["Rebuilt from scratch with a FastAPI server and a React interface, with a dark theme and a history of recent conversions."],
  },
  {
    date: "2025-04-07",
    title: "First release",
    items: ["AllConverter converts images, audio, video and documents in one place."],
  },
];

export const CHANGELOG_UPDATED = CHANGELOG[0]!.date;
