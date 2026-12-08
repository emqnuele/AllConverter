// who made what the site is built on; kept apart from the 3d engine so the credits page never loads three.js

export interface ModelCredit {
  /** the device id in the mockup studio */
  id: string;
  device: string;
  /** the title the author gave it */
  title: string;
  author: string;
  authorUrl: string;
  url: string;
  changes: string;
}

export const CC_BY = { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" };

// every model is optimized for the web (meshes compressed, textures resized to webp), which counts as a change under cc by
const OPTIMIZED = "Meshes compressed with Meshopt, textures resized and converted to WebP.";

export const MODEL_CREDITS: ModelCredit[] = [
  { id: "iphone-17-pro-max", device: "iPhone 17 Pro Max", title: "iPhone 17 Pro Max", author: "MajdyModels", authorUrl: "https://sketchfab.com/MG990", url: "https://sketchfab.com/3d-models/iphone-17-pro-max-87fc1df741384124a8ce0226d2b2058d", changes: OPTIMIZED },
  { id: "iphone-15-pro-max", device: "iPhone 15 Pro Max", title: "Apple iPhone 15 Pro Max Black", author: "polyman", authorUrl: "https://sketchfab.com/Polyman_3D", url: "https://sketchfab.com/3d-models/apple-iphone-15-pro-max-black-df17520841214c1792fb8a44c6783ee7", changes: OPTIMIZED },
  { id: "iphone-13-pro-max", device: "iPhone 13 Pro Max", title: "Apple iPhone 13 Pro Max", author: "DatSketch", authorUrl: "https://sketchfab.com/DatSketch", url: "https://sketchfab.com/3d-models/apple-iphone-13-pro-max-4328dea00e47497dbeac73c556121bc9", changes: `${OPTIMIZED} The cover glass is hidden so your picture shows through.` },
  { id: "ipad-mini", device: "iPad mini", title: "IPad Mini 6 2021", author: "DatSketch", authorUrl: "https://sketchfab.com/DatSketch", url: "https://sketchfab.com/3d-models/ipad-mini-6-2021-f363c2b1c74a462588db184bd4fb024e", changes: OPTIMIZED },
  { id: "macbook-pro-14", device: "MacBook Pro 14 OLED", title: "MacBook Pro PROLED XDR", author: "Ranguel", authorUrl: "https://sketchfab.com/Ranguel", url: "https://sketchfab.com/3d-models/macbook-pro-proled-xdr-3e67c4dc4c124d94a33489f844584d08", changes: `${OPTIMIZED} The display glass layers are hidden so your picture shows through.` },
  { id: "macbook-pro-16", device: "MacBook Pro 16", title: "macbook pro M3 16 inch 2024", author: "jackbaeten", authorUrl: "https://sketchfab.com/jackbaeten", url: "https://sketchfab.com/3d-models/macbook-pro-m3-16-inch-2024-8e34fc2b303144f78490007d91ff57c4", changes: `${OPTIMIZED} A layer over the display is hidden so your picture shows through.` },
  { id: "macbook-air", device: "MacBook Air", title: "Macbook Air", author: "Jakob", authorUrl: "https://sketchfab.com/jakob3dlindblom", url: "https://sketchfab.com/3d-models/macbook-air-5d42afbf23314921aed849ef7afc863c", changes: `${OPTIMIZED} Some glossy black parts are made matte.` },
  { id: "pro-display-xdr", device: "Pro Display XDR", title: "Apple Pro Display XDR", author: "CG Asura", authorUrl: "https://sketchfab.com/CG.Asura", url: "https://sketchfab.com/3d-models/apple-pro-display-xdr-d1df9f232006487c90be4adbf9e61bf4", changes: `${OPTIMIZED} The screen is split from the frame, and the power cable and hidden helper shapes are removed.` },
  { id: "apple-watch", device: "Apple Watch", title: "Apple Watch Series 7 - Free Watch-Face SDC™", author: "SDC PERFORMANCE™", authorUrl: "https://sketchfab.com/3Duae", url: "https://sketchfab.com/3d-models/apple-watch-series-7-free-watch-face-sdctm-cf15ecbf159f42a28df5e56bdfa666bb", changes: OPTIMIZED },
];

export const modelCredit = (id: string): ModelCredit | undefined => MODEL_CREDITS.find((m) => m.id === id);

export interface LibraryCredit {
  name: string;
  url: string;
  license: string;
  use: string;
}

export const AI_CREDITS: LibraryCredit[] = [
  { name: "IS-Net (DIS)", url: "https://github.com/xuebinqin/DIS", license: "Apache-2.0", use: "Fast background removal" },
  { name: "BiRefNet", url: "https://github.com/ZhengPeng7/BiRefNet", license: "MIT", use: "Detailed background removal" },
  { name: "RNNoise", url: "https://github.com/xiph/rnnoise", license: "BSD-3-Clause", use: "Removing background noise from sound" },
  { name: "Bergamot translator", url: "https://github.com/browsermt/bergamot-translator", license: "MPL-2.0", use: "Translating PDFs and subtitles on your device" },
  { name: "Whisper", url: "https://github.com/openai/whisper", license: "MIT", use: "Transcribing speech and generating subtitles" },
  { name: "MI-GAN", url: "https://github.com/Picsart-AI-Research/MI-GAN", license: "MIT", use: "Erasing objects from photos" },
  { name: "Real-ESRGAN", url: "https://github.com/xinntao/Real-ESRGAN", license: "BSD-3-Clause", use: "Upscaling images 2× and 4×" },
  { name: "YuNet face detector", url: "https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet", license: "MIT", use: "Finding faces to blur" },
  { name: "Tesseract", url: "https://github.com/tesseract-ocr/tesseract", license: "Apache-2.0", use: "Reading text in pictures and scanned PDFs, in tesseract.js (Apache-2.0)" },
  { name: "LPD-YuNet plate detector", url: "https://github.com/opencv/opencv_zoo/tree/main/models/license_plate_detection_yunet", license: "Apache-2.0", use: "Finding licence plates to blur" },
];

export const LIBRARY_CREDITS: LibraryCredit[] = [
  { name: "three.js", url: "https://threejs.org", license: "MIT", use: "3D devices and shapes in mockups" },
  { name: "PDF.js", url: "https://mozilla.github.io/pdf.js/", license: "Apache-2.0", use: "Reading and drawing PDFs" },
  { name: "pdf-lib", url: "https://pdf-lib.js.org", license: "MIT", use: "Editing and building PDFs" },
  { name: "Mediabunny", url: "https://mediabunny.dev", license: "MPL-2.0", use: "Reading and writing video and audio" },
  { name: "ONNX Runtime Web", url: "https://onnxruntime.ai", license: "MIT", use: "Running the AI models in your browser" },
  { name: "jSquash", url: "https://github.com/jamsinclair/jSquash", license: "Apache-2.0", use: "AVIF, WebP, JPEG and PNG encoding" },
  { name: "heic-to", url: "https://github.com/hoppergee/heic-to", license: "LGPL-3.0", use: "Opening HEIC photos" },
  { name: "SheetJS", url: "https://sheetjs.com", license: "Apache-2.0", use: "Spreadsheets" },
  { name: "Mammoth", url: "https://github.com/mwilliamson/mammoth.js", license: "BSD-2-Clause", use: "Reading Word files" },
  { name: "libarchive.js", url: "https://github.com/nika-begiashvili/libarchivejs", license: "MIT", use: "Opening ZIP, RAR, 7z and TAR archives (libarchive, BSD-2-Clause)" },
  { name: "uqr", url: "https://github.com/unjs/uqr", license: "MIT", use: "Making QR codes" },
  { name: "gifenc", url: "https://github.com/mattdesl/gifenc", license: "MIT", use: "Making GIFs" },
  { name: "fflate", url: "https://github.com/101arrowz/fflate", license: "MIT", use: "Writing ZIP and gzip files" },
  { name: "LibRaw", url: "https://www.libraw.org", license: "LGPL-2.1 / CDDL-1.0", use: "Opening RAW photos (DNG, CR2, NEF, ARW)" },
  { name: "VTracer", url: "https://github.com/visioncortex/vtracer", license: "MIT", use: "Turning pictures into SVG" },
  { name: "fonteditor-core", url: "https://github.com/kekee000/fonteditor-core", license: "MIT", use: "Converting TTF, OTF and WOFF fonts" },
  { name: "woff2-encoder", url: "https://github.com/itskyedo/woff2-encoder", license: "MIT", use: "WOFF2 fonts (Google's woff2, MIT)" },
  { name: "Calibre", url: "https://calibre-ebook.com", license: "GPL-3.0", use: "Converting ebooks on the server" },
  { name: "yaml", url: "https://github.com/eemeli/yaml", license: "ISC", use: "Reading and writing YAML" },
  { name: "React", url: "https://react.dev", license: "MIT", use: "The interface" },
  { name: "Motion", url: "https://motion.dev", license: "MIT", use: "Animations" },
  { name: "Lucide", url: "https://lucide.dev", license: "ISC", use: "Icons" },
  { name: "Outfit", url: "https://fonts.google.com/specimen/Outfit", license: "OFL-1.1", use: "The typeface" },
  { name: "Caveat", url: "https://fonts.google.com/specimen/Caveat", license: "OFL-1.1", use: "Handwritten text in the image editor" },
  { name: "Dancing Script", url: "https://fonts.google.com/specimen/Dancing+Script", license: "OFL-1.1", use: "Script text in the image editor" },
  { name: "Great Vibes", url: "https://fonts.google.com/specimen/Great+Vibes", license: "OFL-1.1", use: "Elegant text in the image editor" },
  { name: "Noto Sans and Noto Serif", url: "https://fonts.google.com/noto", license: "OFL-1.1", use: "Text in translated PDFs" },
];
