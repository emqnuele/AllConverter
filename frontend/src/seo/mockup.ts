// every mockup page: a device or a use, the words people search for it with, and how the studio opens for it

export type MockupGroup = "Devices" | "Uses";

export interface MockupFaq {
  q: string;
  a: string;
}

/** how the studio is set up when it opens from this page; ids are the studio's own, kept as plain strings so this file stays light */
export interface MockupPreset {
  devices: string[];
  ratio?: string;
  layout?: string;
  /** a starting angle, in the studio's convention: negative rx looks from above */
  pose?: { rx: number; ry: number; rotate: number };
  /** the canvas size to use instead of `ratio` when another device is picked on this page */
  ratioFor?: Record<string, string>;
  recipe?: "reveal" | "loop" | "turntable" | "tour" | "walkthrough" | "teaser";
  headline?: string;
}

export interface MockupPage {
  slug: string;
  group: MockupGroup;
  title: string;
  /** the title as a verb phrase for "how do i …?" */
  task: string;
  short: string;
  why: string;
  how: string;
  preset: MockupPreset;
  faq: MockupFaq[];
}

const LOCAL = "The 3D models are drawn by your own graphics card in the browser, so your screenshots and recordings are never uploaded.";

const TILT = { rx: -6, ry: 28, rotate: 0 };
const HERO = { rx: -16, ry: -12, rotate: 4 };

export const MOCKUP_PAGES: MockupPage[] = [
  {
    slug: "iphone-mockup",
    group: "Devices",
    title: "iPhone mockup",
    task: "make an iPhone mockup",
    short: "iPhone",
    why: "Put an app screenshot or a screen recording on a real 3D iPhone, in any colour and at any angle.",
    how: `The screenshot is mapped onto the screen of a 3D iPhone 17 Pro Max, 15 Pro Max or 13 Pro Max, under the glass, with the notch or Dynamic Island in place. Pick a colour, turn the phone with the angle strip or by dragging it, switch to landscape, and light it with a studio, gradient or animated backdrop. ${LOCAL}`,
    preset: { devices: ["iphone-17-pro-max"], pose: TILT },
    faq: [
      { q: "Which iPhone models are there?", a: "The iPhone 17 Pro Max, iPhone 15 Pro Max and iPhone 13 Pro Max, each in its own colours, plus a plain screenshot frame for any other phone." },
      { q: "Does a long screenshot fit?", a: "Yes. A tall screenshot fills the screen and you choose which part shows. In a video it can scroll from top to bottom on its own." },
    ],
  },
  {
    slug: "ipad-mockup",
    group: "Devices",
    title: "iPad mockup",
    task: "make an iPad mockup",
    short: "iPad",
    why: "Show a tablet app or a website on a 3D iPad, upright or in landscape.",
    how: `The picture goes onto the screen of a 3D iPad mini, in portrait or landscape. Turn it to any angle, cast a soft shadow on the backdrop and add a headline beside it. ${LOCAL}`,
    preset: { devices: ["ipad-mini"], pose: TILT },
    faq: [{ q: "Can the iPad lie in landscape?", a: "Yes. Choose Landscape under the device, and the screen turns with it." }],
  },
  {
    slug: "macbook-mockup",
    group: "Devices",
    title: "MacBook mockup",
    task: "make a MacBook mockup",
    short: "MacBook",
    why: "Present a website, a web app or a desktop screenshot on a 3D MacBook Pro or MacBook Air.",
    how: `The screenshot fills the display of a 3D MacBook Pro 14, MacBook Pro 16 or MacBook Air, open at a natural angle with the keyboard and the lid in real light. Turn it round, look from above or from the side, and save a 4K picture or a video. ${LOCAL}`,
    preset: { devices: ["macbook-pro-14"], pose: { rx: -12, ry: -18, rotate: 0 } },
    faq: [{ q: "What size should my screenshot be?", a: "A screenshot of a full Mac screen fits best, for example 2880 × 1800 or 3024 × 1964. Other sizes are filled or fitted, whichever you choose." }],
  },
  {
    slug: "monitor-mockup",
    group: "Devices",
    title: "Desktop monitor mockup",
    task: "make a desktop monitor mockup",
    short: "Monitor",
    why: "Show a dashboard or a desktop app on a large 3D studio display.",
    how: `The screenshot sits on a 3D Pro Display XDR on its stand, with the light falling across the glass. Turn it, move closer or further, and pair it with a laptop or a phone for a full set. ${LOCAL}`,
    preset: { devices: ["pro-display-xdr"] },
    faq: [],
  },
  {
    slug: "apple-watch-mockup",
    group: "Devices",
    title: "Apple Watch mockup",
    task: "make an Apple Watch mockup",
    short: "Watch",
    why: "Show a watch face or a watch app on a 3D Apple Watch.",
    how: `The picture is mapped onto the rounded screen of a 3D Apple Watch, on a square canvas by default. Turn the watch to show the crown, and save it on a clean or animated backdrop. ${LOCAL}`,
    preset: { devices: ["apple-watch"], ratio: "1:1", pose: HERO },
    faq: [],
  },
  {
    slug: "browser-mockup",
    group: "Devices",
    title: "Browser mockup",
    task: "make a browser mockup",
    short: "Browser",
    why: "Put a website screenshot in a clean browser window with your own address in the bar.",
    how: `The screenshot is framed in a Safari, Chrome, Arc or minimal browser window, light or dark, that takes the shape of your picture. Type the address and the tab title, round the corners, tilt it in perspective and place it on a backdrop. ${LOCAL}`,
    preset: { devices: ["browser"] },
    faq: [{ q: "Can I change the address in the bar?", a: "Yes. Type any address and tab title in the device panel. They are drawn as part of the window, so they stay sharp at every export size." }],
  },
  {
    slug: "screenshot-beautifier",
    group: "Devices",
    title: "Screenshot beautifier",
    task: "make a screenshot look better",
    short: "Screenshot",
    why: "Turn a plain screenshot into a polished picture with rounded corners, a frame, a shadow and a background.",
    how: `The screenshot keeps its own shape and gets rounded corners, a glass, metal, bezel, stacked or polaroid frame, a soft or cast shadow, and a gradient, studio or animated background. Tilt it in 3D, add a headline and save a PNG up to four times the canvas size. ${LOCAL}`,
    preset: { devices: ["screenshot"], ratio: "4:3" },
    faq: [{ q: "Is the picture scaled down?", a: "No. The export is drawn at the size you pick, up to four times the canvas, so a sharp screenshot stays sharp." }],
  },
  {
    slug: "app-store-screenshots",
    group: "Uses",
    title: "App Store screenshot maker",
    task: "make App Store screenshots",
    short: "App Store",
    why: "Make App Store and Google Play screenshots with your app on a 3D phone and a headline above it, at the exact sizes the stores ask for.",
    how: `The canvas starts at the App Store's 6.9 inch size, 1320 × 2868, with the phone rising from below a headline. Switch to the 6.5 inch, iPad 13 inch, Mac or Google Play sizes, add one slide per screen, and save them all at once as a ZIP. ${LOCAL}`,
    preset: {
      devices: ["iphone-17-pro-max"],
      ratio: "as-iphone-69",
      ratioFor: { "ipad-mini": "as-ipad-13", "macbook-pro-14": "as-mac", "pro-display-xdr": "as-mac", browser: "as-mac", screenshot: "as-mac" },
      layout: "bleed",
      headline: "Your headline",
    },
    faq: [
      { q: "Which store sizes are there?", a: "App Store iPhone 6.9 and 6.5 inch, iPad 13 inch and Mac, plus Google Play phone and feature graphic." },
      { q: "Can I make all my screenshots at once?", a: "Yes. Duplicate the slide for each screen, change the screenshot and the headline, and save every slide together in one ZIP." },
    ],
  },
  {
    slug: "video-mockup",
    group: "Uses",
    title: "Video mockup",
    task: "make a video mockup",
    short: "Video",
    why: "Play a screen recording inside a 3D device, with the camera moving around it, and save it as a video.",
    how: `Drop a screen recording and it plays on the device's screen. Pick a ready motion such as a reveal, a hero loop or a turntable, or set camera moves, zooms and entrances on the timeline, then save MP4, WebM or GIF. Several slides play one after another as one video. ${LOCAL}`,
    preset: { devices: ["iphone-17-pro-max"], recipe: "reveal" },
    faq: [
      { q: "Which video formats can I save?", a: "MP4, WebM and GIF. The video is encoded on your device with its own hardware encoder." },
      { q: "Can I edit the video afterwards?", a: "Yes. Open it in the video editor from the Motion panel to cut it, add sound or captions." },
    ],
  },
  {
    slug: "responsive-mockup",
    group: "Uses",
    title: "Responsive mockup",
    task: "make a responsive mockup",
    short: "Responsive",
    why: "Show the same website on a laptop, a tablet and a phone in one picture.",
    how: `A MacBook, an iPad and an iPhone are placed together. Drop a screenshot on each, then pick an arrangement such as centred, overlapping, an arc or a cascade, and set one angle for all of them at once. ${LOCAL}`,
    preset: { devices: ["macbook-pro-14", "ipad-mini", "iphone-17-pro-max"], layout: "overlap" },
    faq: [{ q: "Can I use different screenshots on each device?", a: "Yes. Select a device and drop or paste its own screenshot; the others keep theirs." }],
  },
  {
    slug: "social-media-mockup",
    group: "Uses",
    title: "Social media mockup",
    task: "make a mockup for social media",
    short: "Social",
    why: "Make a post for Instagram, X, LinkedIn or TikTok with your app on a 3D device.",
    how: `The canvas starts as an Instagram portrait post. Switch to a story, an X or LinkedIn post, a YouTube thumbnail or a Product Hunt gallery size, add a headline and save an image or a short looping video. ${LOCAL}`,
    preset: { devices: ["iphone-17-pro-max"], ratio: "ig-portrait", layout: "text-above", headline: "Your headline", pose: HERO },
    faq: [],
  },
];

export const mockupPath = (p: MockupPage | null) => (p ? `/mockup/${p.slug}` : "/mockup");
export const findMockupPage = (slug: string) => MOCKUP_PAGES.find((p) => p.slug === slug) ?? null;

export const MOCKUP_GROUPS: { title: MockupGroup; pages: MockupPage[] }[] = (["Devices", "Uses"] as MockupGroup[]).map((title) => ({
  title,
  pages: MOCKUP_PAGES.filter((p) => p.group === title),
}));

export function relatedMockup(p: MockupPage, limit = 8): MockupPage[] {
  const other = MOCKUP_PAGES.filter((o) => o.group !== p.group);
  const same = MOCKUP_PAGES.filter((o) => o.group === p.group && o !== p);
  // a device page leads to the uses first, and a use to the devices
  return [...other, ...same].slice(0, limit);
}
