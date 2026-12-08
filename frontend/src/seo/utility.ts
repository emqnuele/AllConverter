// the stand-alone tools that are neither a converter pair nor an editor: subtitles, archives and saved recipes
import type { Faq } from "./catalog";

export type UtilityId = "subtitles" | "archive" | "recipes" | "qr" | "favicon" | "gif" | "collage";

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
  {
    id: "qr",
    path: "/qr-code-generator",
    title: "Free QR code generator: links, Wi-Fi, contacts, with your logo | AllConverter",
    description:
      "Make QR codes for links, Wi-Fi passwords, contact cards, emails, calls and texts. Rounded dots, colours and a logo in the middle, saved as PNG, JPG or SVG. Free, no sign-up, and the codes never expire.",
    h1: "QR code generator",
    lede: "Links, Wi-Fi, contact cards and more, with your colours and logo. Codes that never expire.",
    how: "The code is drawn in your browser from what you type, so your Wi-Fi password or contact details are never sent anywhere. It points straight at your link rather than at a redirect, so it keeps working forever and nobody tracks the scans. Adding a logo switches the code to its strongest error correction, which still reads with up to 30% of it covered.",
    faq: [
      { q: "Do the QR codes expire?", a: "Never. The code holds your link or text itself, not a short link through someone's server, so there is nothing that can be switched off or start charging later." },
      { q: "Can guests join my Wi-Fi with it?", a: "Yes. Choose Wi-Fi, type the network name and password, and print the code. Phone cameras on iPhone and Android offer to join the network when they see it." },
      { q: "Which format should I save?", a: "SVG for print and design tools, since it stays sharp at any size. PNG for documents, slides and websites. JPG where only JPG is accepted." },
      { q: "Will it still scan with my colours and logo?", a: "Keep the dots darker than the background and the logo at its default size, and it scans like a plain code. The tool warns you when the colours are too close to read reliably." },
    ],
  },
  {
    id: "favicon",
    path: "/favicon-generator",
    title: "Favicon generator: ICO, Apple touch icon and web manifest from any image | AllConverter",
    description:
      "Make every favicon a website needs from a logo or a few letters: favicon.ico, PNG sizes, the Apple touch icon, maskable Android icons and site.webmanifest, with the HTML to paste. Free and private.",
    h1: "Favicon generator",
    lede: "Every icon a website needs, from one logo or a letter, with the HTML to paste.",
    how: "The icons are drawn in your browser. Small sizes are made by halving the picture step by step, which keeps 16 pixel icons crisp. The Apple touch icon gets a solid background because iOS shows transparency as black, and the maskable Android icon keeps the picture inside the middle 80%, the part every launcher shape leaves visible.",
    faq: [
      { q: "Which files do I get?", a: "favicon.ico with 16, 32 and 48 pixel pictures, PNGs at 16, 32 and 96 pixels, apple-touch-icon.png at 180 pixels, 192 and 512 pixel app icons, a maskable 512 pixel icon, site.webmanifest, favicon.svg when you start from an SVG or letters, and the HTML lines to paste, all in one ZIP." },
      { q: "Do I still need favicon.ico?", a: "Yes. Browsers look for /favicon.ico on their own, and so do RSS readers, bookmarks and search results. The PNGs and the SVG are picked by newer browsers where the HTML points to them." },
      { q: "What is a maskable icon?", a: "Android cuts app icons into a circle, a squircle or a teardrop, depending on the phone. A maskable icon fills its whole square with colour and keeps the logo in the safe middle, so nothing important is cut off." },
    ],
  },
  {
    id: "gif",
    path: "/gif-maker",
    title: "GIF maker: make an animated GIF from pictures | AllConverter",
    description:
      "Turn photos, screenshots or drawings into an animated GIF. Order the frames, set the speed, boomerang or crossfade, pick the size and colours, and watch it play before saving. No upload, no watermark.",
    h1: "GIF maker",
    lede: "Pictures in, animated GIF out. Set the order, the speed and the size, and watch it before you save.",
    how: "Each frame is drawn at the size you pick and reduced to its own palette of up to 256 colours, the limit of the GIF format, then the frames are packed with their timing into one file, all in your browser. Numbered files are put in order on their own, so frame-01 to frame-40 play as they should.",
    faq: [
      { q: "How do I make the GIF smaller?", a: "Pick a smaller width, fewer colours or fewer frames. Photos need more colours than drawings; screenshots and cartoons often look the same with 64." },
      { q: "Can I make a GIF from a video?", a: "Yes, with the converter: drop the video there and pick GIF. This tool is for still pictures." },
      { q: "Is there a watermark?", a: "No. The GIF is yours, made on your device, with nothing added." },
    ],
  },
  {
    id: "collage",
    path: "/collage-maker",
    title: "Photo collage maker: grids and layouts for up to 16 photos | AllConverter",
    description:
      "Put up to 16 photos together in a grid or a layout with a big feature photo, for Instagram posts and stories, prints or wallpapers. Move and zoom each photo, set the spacing and corners. Free, nothing uploaded.",
    h1: "Collage maker",
    lede: "Up to 16 photos in a grid or a layout, for posts, stories and prints.",
    how: "Your photos are opened and drawn in your browser. Each one fills its frame and can be dragged to choose what shows, or zoomed in; the collage is drawn again at full size when you save, up to 4096 pixels on the long side, so nothing is uploaded and nothing is compressed by a server.",
    faq: [
      { q: "Which size should I use for Instagram?", a: "Square or Portrait 4:5 for posts and Story 9:16 for stories, at 1080 pixels. Use 2048 or 4096 pixels for prints." },
      { q: "How do I choose what part of a photo shows?", a: "Drag the photo inside its frame, and zoom it with the slider or the mouse wheel once it is selected." },
      { q: "Can I reorder the photos?", a: "Yes. Select one and move it earlier or later, or shuffle them all. Replace swaps in another photo and keeps the place." },
    ],
  },
];

export const utilityPage = (id: UtilityId) => UTILITY_PAGES.find((p) => p.id === id)!;
export const findUtility = (path: string) => UTILITY_PAGES.find((p) => p.path === path) ?? null;
