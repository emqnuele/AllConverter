// the stand-alone tools that are neither a converter pair nor an editor: subtitles, archives and saved recipes
import type { Faq } from "./catalog";

export type UtilityId = "subtitles" | "archive" | "recipes";

export interface UtilityPage {
  id: UtilityId;
  path: string;
  title: string;
  description: string;
  h1: string;
  lede: string;
  how: string;
  faq: Faq[];
}

export const UTILITY_PAGES: UtilityPage[] = [
  {
    id: "subtitles",
    path: "/subtitles",
    title: "Subtitle editor: convert, sync, translate and generate subtitles | AllConverter",
    description:
      "Convert SRT, VTT, ASS and SBV subtitles, shift and stretch their timing, fix lines, translate them and generate subtitles from audio or video with Whisper. Free, and it all runs in your browser.",
    h1: "Subtitle editor",
    lede: "Convert, sync, translate and generate subtitles on your device.",
    how: "Subtitle files are read and written in your browser: SRT, WebVTT, ASS and SSA, YouTube's SBV and plain text. Timings can be shifted, stretched between two frame rates or fitted to two known lines. Translation uses Firefox's translation models and generation uses Whisper, both running on your device, so neither the subtitles nor the recording are uploaded.",
    faq: [
      { q: "How do I fix subtitles that are out of sync?", a: "If every line is early or late by the same amount, enter the delay under Shift. If the gap grows through the film, the subtitles were made for another frame rate: pick the two rates under Frame rate, such as 25 to 23.976. Or type the right time of the first and last line and every line in between is fitted to them." },
      { q: "Can it make subtitles from a video?", a: "Yes. Drop the video or a sound recording and press Generate. Whisper listens on your device and writes timed lines in about a hundred languages, which you can correct, translate and save." },
      { q: "Which languages can it translate between?", a: "English to and from about forty languages, including Italian, Spanish, French, German, Portuguese, Dutch, Polish, Russian, Ukrainian, Turkish, Arabic, Hindi, Japanese, Korean and Chinese. Pairs without English go through English." },
      { q: "Are styles kept when converting ASS subtitles?", a: "The text and timing are kept in every format, with line breaks. ASS styles, positions and effects only exist in ASS; when saving as SRT or VTT they are dropped, and saving as ASS writes one clean default style." },
    ],
  },
  {
    id: "archive",
    path: "/archive",
    title: "Open RAR, 7z and ZIP files online, extract and create archives | AllConverter",
    description:
      "Open ZIP, RAR, 7z, TAR, GZ, ISO and CAB archives in your browser, including password protected ones, extract single files or everything, and pack files into a ZIP or TAR.GZ. Nothing is uploaded.",
    h1: "Open and create archives",
    lede: "Look inside ZIP, RAR and 7z files, extract what you need, or pack files into a new archive.",
    how: "Archives are opened by libarchive, the library behind the tar command on macOS and BSD, compiled to WebAssembly and running in your browser. It reads ZIP, RAR 4 and 5, 7z, TAR with gzip, bzip2 or xz, ISO, CAB, CPIO and LZH, with AES encrypted ZIP and RAR and 7z passwords. New archives are packed as ZIP or TAR.GZ on your device.",
    faq: [
      { q: "Can I open a password protected archive?", a: "Yes. Enter the password when the archive asks for it. It is used on your device only, to decrypt the files, and never sent anywhere." },
      { q: "Can I extract just one file?", a: "Yes. The archive lists its folders and files without unpacking anything; tick the files you want and save them, or save everything as a ZIP." },
      { q: "Is there a size limit?", a: "The archive and the files taken out of it have to fit in the browser's memory, which in practice means up to about 2 GB on a computer and less on a phone." },
      { q: "Can I make a 7z or RAR file?", a: "New archives are made as ZIP, which every computer and phone opens, or as TAR.GZ for Linux and servers. RAR can only be made with WinRAR, and 7z packing is not available in the browser yet." },
    ],
  },
  {
    id: "recipes",
    path: "/recipes",
    title: "Batch recipes: save a chain of image steps and run it on many files | AllConverter",
    description:
      "Save a chain of steps, such as resize, remove metadata and convert to WebP at 80%, run it on a whole batch of images in your browser, and share the recipe as a link. No upload, no sign-up.",
    h1: "Recipes",
    lede: "Chain steps once, run them on a whole batch, share them as a link.",
    how: "A recipe is a list of steps that run one after another on every file: resize, crop to a shape, rotate, adjust, remove metadata, add a watermark, convert. It is saved in your browser, and the link to share it holds the whole recipe after the # sign, a part of a web address browsers never send to a server, so sharing a recipe shares no files and no data.",
    faq: [
      { q: "Where are my recipes kept?", a: "In your browser's storage on this device. Nothing is saved on a server. To use a recipe on another device, or to give it to someone, copy its link." },
      { q: "What is in a recipe link?", a: "Only the steps and their settings, packed into the part of the address after the # sign. Browsers keep that part to themselves, so not even our server sees the recipe, and no file ever travels with it." },
      { q: "How many files can a recipe run on?", a: "As many as you drop. They are processed on your device a few at a time, and saved one by one or together as a ZIP." },
    ],
  },
];

export const utilityPage = (id: UtilityId) => UTILITY_PAGES.find((p) => p.id === id)!;
export const findUtility = (path: string) => UTILITY_PAGES.find((p) => p.path === path) ?? null;
