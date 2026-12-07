// the templates the mockup landing offers; kept free of imports so the landing stays light, the studio builds them

export type TemplateId = "app-store" | "product-hunt" | "hero" | "carousel" | "launch-post";

export interface TemplateSize {
  /** a canvas size from the studio's list */
  ratio: string;
  label: string;
}

export interface TemplateInfo {
  id: TemplateId;
  label: string;
  blurb: string;
  /** how many screenshots it is made for; one slide each when `perSlide` */
  min: number;
  max: number;
  perSlide: boolean;
  sizes: TemplateSize[];
}

export const TEMPLATES: TemplateInfo[] = [
  {
    id: "app-store",
    label: "App Store screenshots",
    blurb: "Up to 10 screenshots, one slide each with its own headline, saved as a ZIP at the exact size the store asks for",
    min: 1,
    max: 10,
    perSlide: true,
    sizes: [
      { ratio: "as-iphone-69", label: "iPhone 6.9\"" },
      { ratio: "as-iphone-65", label: "iPhone 6.5\"" },
      { ratio: "as-ipad-13", label: "iPad 13\"" },
      { ratio: "gp-phone", label: "Google Play" },
    ],
  },
  {
    id: "product-hunt",
    label: "Product Hunt launch",
    blurb: "Gallery images with the pitch beside the product",
    min: 1,
    max: 6,
    perSlide: true,
    sizes: [{ ratio: "producthunt", label: "Gallery" }],
  },
  {
    id: "hero",
    label: "Website hero",
    blurb: "A laptop, and a phone if you add a second screenshot, under a headline",
    min: 1,
    max: 2,
    perSlide: false,
    sizes: [
      { ratio: "hero", label: "Hero" },
      { ratio: "og", label: "Link preview" },
    ],
  },
  {
    id: "carousel",
    label: "Instagram carousel",
    blurb: "A swipeable set, one phone and one line per slide",
    min: 1,
    max: 10,
    perSlide: true,
    sizes: [
      { ratio: "ig-portrait", label: "Portrait" },
      { ratio: "ig-post", label: "Square" },
    ],
  },
  {
    id: "launch-post",
    label: "Launch post",
    blurb: "Up to three phones side by side under one headline",
    min: 1,
    max: 3,
    perSlide: false,
    sizes: [
      { ratio: "x-post", label: "X" },
      { ratio: "li-post", label: "LinkedIn" },
    ],
  },
];

export const templateInfo = (id: string) => TEMPLATES.find((t) => t.id === id);
