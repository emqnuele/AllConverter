// every image tool, its public page and the words people search for it with; read by the app and by the prerenderer

export type ImageToolId = "resize" | "crop" | "rotate" | "adjust" | "curves" | "filters" | "text" | "draw" | "frame" | "watermark" | "layers" | "retouch" | "wand" | "blur" | "metadata";

export type ImageGroup = "Size and shape" | "Look" | "Retouch" | "Privacy";

export interface ImageFaq {
  q: string;
  a: string;
}

/** settings a page opens the studio with, on top of the defaults */
export interface ImagePreset {
  filter?: string;
  blurMode?: "blur" | "pixelate" | "fill";
  resizeMode?: "pad";
  flip?: boolean;
  /** the retouch brush the page starts with */
  brush?: "erase" | "heal" | "clone" | "push";
  /** what the magic wand does to the area it picks */
  wandAction?: "delete" | "fill";
  /** corner rounding, in percent */
  radius?: number;
}

export interface ImagePage {
  slug: string;
  tool: ImageToolId;
  group: ImageGroup;
  /** the page title, as people search for it */
  title: string;
  /** the title as a verb phrase for "how do i …?", when the title doesn't read as one */
  task?: string;
  /** a shorter name for buttons and link lists */
  short: string;
  why: string;
  how: string;
  preset?: ImagePreset;
  faq: ImageFaq[];
}

export const IMAGE_TOOLS: { id: ImageToolId; verb: string; group: ImageGroup }[] = [
  { id: "resize", verb: "Resize", group: "Size and shape" },
  { id: "crop", verb: "Crop", group: "Size and shape" },
  { id: "rotate", verb: "Rotate and flip", group: "Size and shape" },
  { id: "adjust", verb: "Adjust", group: "Look" },
  { id: "curves", verb: "Curves and levels", group: "Look" },
  { id: "filters", verb: "Filters", group: "Look" },
  { id: "text", verb: "Add text", group: "Look" },
  { id: "draw", verb: "Draw and annotate", group: "Look" },
  { id: "frame", verb: "Border and frame", group: "Look" },
  { id: "watermark", verb: "Watermark", group: "Look" },
  { id: "layers", verb: "Layers", group: "Look" },
  { id: "retouch", verb: "Retouch", group: "Retouch" },
  { id: "wand", verb: "Magic wand", group: "Retouch" },
  { id: "blur", verb: "Blur and pixelate", group: "Privacy" },
  { id: "metadata", verb: "Remove metadata", group: "Privacy" },
];

export const IMAGE_PAGES: ImagePage[] = [
  {
    slug: "resize",
    tool: "resize",
    group: "Size and shape",
    title: "Resize image",
    short: "Resize image",
    why: "Make photos the exact size a website, form or social network asks for, in pixels or percent.",
    how: "Pick a width and height, a percentage, or a ready size such as an Instagram post or a YouTube thumbnail. The browser's high quality resampler scales the picture, and many images can be resized together and saved as a ZIP.",
    faq: [
      { q: "Can I resize many images at once?", a: "Yes. Drop as many images as you like; the size you choose applies to all of them, and they download together as a ZIP." },
      { q: "Will the image get distorted?", a: "No. The proportions are kept unless you choose Exact, stretch. To reach an exact size without cropping, choose Exact, add borders, which fills the free space with a colour or a blurred copy of the photo." },
    ],
  },
  {
    slug: "crop",
    tool: "crop",
    group: "Size and shape",
    title: "Crop image",
    short: "Crop image",
    why: "Cut a photo down to the part that matters, freely or to a ratio such as square, 4:5 or 16:9.",
    how: "Drag the frame or its corners over the photo, or type the size in pixels. Ratios for profile pictures, posts, stories and banners are one click away, and the crop can be repeated on every image in a batch.",
    faq: [
      { q: "Can I crop to an exact size in pixels?", a: "Yes. Type the width and height of the crop, or crop to a ratio and then set the final size with Resize." },
      { q: "Is the quality reduced?", a: "Cropping only removes pixels at the edges. Save as PNG to keep every remaining pixel exactly as it was, or as JPG or WebP at high quality for a smaller file." },
    ],
  },
  {
    slug: "rotate",
    tool: "rotate",
    group: "Size and shape",
    title: "Rotate image",
    short: "Rotate image",
    why: "Turn sideways and upside-down photos the right way up, or straighten a tilted horizon.",
    how: "Rotate by quarter turns, flip horizontally or vertically, and straighten by up to 45 degrees with a fine slider. When straightening, the photo is enlarged just enough that no empty corners show.",
    faq: [
      { q: "Can I rotate several photos at once?", a: "Yes. The rotation applies to every image you drop, and they download together as a ZIP." },
      { q: "Why does my photo look rotated in some apps but not others?", a: "Phones often store a rotation flag instead of turning the pixels. AllConverter reads that flag and saves the picture already turned, so it looks the same everywhere." },
    ],
  },
  {
    slug: "flip",
    tool: "rotate",
    group: "Size and shape",
    title: "Flip image",
    short: "Flip image",
    why: "Mirror a photo or a selfie horizontally, or flip it upside down.",
    how: "Flip horizontally to mirror the picture, as selfie cameras do, or vertically to turn it upside down. Text in the photo reads backwards after a horizontal flip, which is expected.",
    preset: { flip: true },
    faq: [{ q: "Can I mirror a selfie?", a: "Yes. A horizontal flip turns a mirrored selfie back the way others see you, or the other way round." }],
  },
  {
    slug: "photo-editor",
    tool: "adjust",
    group: "Look",
    title: "Online photo editor",
    task: "edit a photo online",
    short: "Photo editor",
    why: "Fix exposure, contrast, colour and sharpness, or give a photo a look with one click, without installing anything.",
    how: "Sliders for exposure, contrast, highlights, shadows, saturation, vibrance, warmth, clarity, dehaze, grain and vignette change the preview as you drag. For finer control there are tone curves for each channel, levels, a colour mixer for eight colour ranges and three way colour grading, plus layers with blend modes and retouch brushes to heal, clone, dodge and burn. Filters such as Vivid, Matte, Noir and Vintage are starting points you can fine tune. Hold the compare button to see the original.",
    faq: [
      { q: "Is the photo uploaded to edit it?", a: "No. Every slider runs in your browser, on your own device, and the photo never leaves it." },
      { q: "Can I apply the same edit to many photos?", a: "Yes. Drop several photos and edit one: the light, colour and filter settings apply to every photo when you save them as a ZIP. Retouching, text and layers stay on the photo you made them on." },
    ],
  },
  {
    slug: "black-and-white",
    tool: "adjust",
    group: "Look",
    title: "Make a photo black and white",
    short: "Black and white",
    why: "Turn colour photos into black and white with depth and contrast, not just a flat grey.",
    how: "The Noir filter converts colour to brightness with the weights the eye uses, then lifts the contrast. Switch to Mono for a softer grey, adjust contrast and shadows to taste, and save.",
    preset: { filter: "noir" },
    faq: [{ q: "Can I make many photos black and white at once?", a: "Yes. Drop them all; the filter applies to every photo and they download together as a ZIP." }],
  },
  {
    slug: "add-text",
    tool: "text",
    group: "Look",
    title: "Add text to image",
    short: "Add text to image",
    why: "Put a title, a caption, a meme line or a label on a photo, in a font that suits it.",
    how: "Click the picture where the text should go and type. Drag it to move it, pull its corner to resize it, and pick a font, colour, outline, shadow or a box behind it. Styles such as Title, Caption, Meme and Signature set it all in one click.",
    faq: [
      { q: "Which fonts can I use?", a: "A clean sans, a rounded display face, serif, mono, a handwritten face, a script and an elegant calligraphic one. The saved image is drawn with the same fonts as the preview, so it looks exactly like what you see." },
      { q: "Can I make a meme?", a: "Yes. Pick the Meme style for bold white letters with a black outline, then type the top and bottom lines as two texts." },
    ],
  },
  {
    slug: "annotate",
    tool: "draw",
    group: "Look",
    title: "Draw on image and annotate screenshots",
    short: "Annotate image",
    why: "Point things out on a screenshot or a photo with arrows, boxes, circles, highlights and freehand lines.",
    how: "Pick a pen, highlighter, line, arrow, rectangle or ellipse and draw straight on the picture. Hold Shift for straight lines and perfect squares. Select a mark to move it, recolour it or delete it.",
    faq: [
      { q: "Can I blur private details on the same screenshot?", a: "Yes. The Privacy tool in the same editor covers names, emails and numbers with blur, pixels or a solid box before you share it." },
      { q: "Are the marks sharp on a large screenshot?", a: "Yes. Marks are drawn again at the full resolution when you save, not scaled up from the preview." },
    ],
  },
  {
    slug: "add-border",
    tool: "frame",
    group: "Look",
    title: "Add border to image",
    short: "Add border",
    why: "Give a photo a white gallery border, rounded corners or a soft shadow, ready for posting or printing.",
    how: "Pick a frame such as Thin white, Gallery, Rounded or Screenshot, or set the border width, colour, corner radius and shadow yourself. A blurred copy of the photo makes a border that matches its colours.",
    faq: [{ q: "Can the corners be transparent?", a: "Yes. Choose a transparent border and save as PNG or WebP, and only the rounded picture remains." }],
  },
  {
    slug: "watermark",
    tool: "watermark",
    group: "Look",
    title: "Add watermark to image",
    short: "Watermark image",
    why: "Mark photos with your name, a copyright line or a logo before you share them.",
    how: "Type a text or drop a logo, then choose its size, colour, opacity, angle and corner, or repeat it across the whole picture so it can't be cropped away. The same watermark is stamped on every image in a batch.",
    faq: [
      { q: "Can I use my logo as a watermark?", a: "Yes. Pick a PNG with transparency for the cleanest result, set its size and opacity, and place it in a corner or tile it across the photo." },
      { q: "Can I watermark many photos at once?", a: "Yes. The watermark is placed at the same relative size and position on every photo, whatever its size, and they download together as a ZIP." },
    ],
  },
  {
    slug: "curves",
    tool: "curves",
    group: "Look",
    title: "Adjust curves and levels online",
    short: "Curves and levels",
    why: "Shape the tones and colours of a photo with the curves, levels and colour grading photographers use.",
    how: "Drag points on the master curve or on the red, green and blue curves, with the photo's histogram drawn behind them. Levels set the black point, white point and midtones; the colour mixer shifts the hue, saturation and brightness of eight colour ranges; colour grading tints the shadows, midtones and highlights. The preview follows every drag.",
    faq: [
      { q: "Can I make an S curve for more contrast?", a: "Yes. Pull a point in the shadows down and one in the highlights up. The Contrast preset does it in one click as a starting point." },
      { q: "Can I edit a single colour channel?", a: "Yes. Switch to the red, green or blue curve to warm, cool or cross-process the picture." },
    ],
  },
  {
    slug: "photo-filters",
    tool: "filters",
    group: "Look",
    title: "Photo filters online",
    task: "add a filter to a photo",
    short: "Photo filters",
    why: "Give a photo a look in one click: vivid, warm, matte, fade, chrome, noir, sepia or vintage.",
    how: "Every filter is shown as a thumbnail of your own photo, so you can see the look before you pick it. A strength slider blends it with the original, and the light and colour sliders fine tune it afterwards. The same filter applies to every photo in a batch.",
    faq: [{ q: "Can I tone a filter down?", a: "Yes. The strength slider goes from the original at 0 to the full look at 100." }],
  },
  {
    slug: "rounded-corners",
    tool: "frame",
    group: "Look",
    title: "Round the corners of an image",
    short: "Rounded corners",
    why: "Give a picture or a screenshot soft rounded corners, with a transparent or coloured background.",
    how: "Set how round the corners are and, if you like, a border and a soft shadow around the picture. With a transparent border, save as PNG or WebP and only the rounded picture remains, ready for slides and websites.",
    preset: { radius: 12 },
    faq: [{ q: "Why are the corners white in my JPG?", a: "JPG can't store transparency. Save as PNG or WebP to keep the corners see-through." }],
  },
  {
    slug: "overlay-images",
    tool: "layers",
    group: "Look",
    title: "Put an image on top of another",
    short: "Overlay images",
    why: "Place a logo, a sticker or a second photo over a picture, or blend two photos together.",
    how: "Add a picture as a layer, then drag it, resize it and rotate it on the photo. Each layer has its own opacity, blend mode such as multiply, screen or overlay, shadow, and a mask you can paint or fade to blend it softly into the photo. Shapes and gradients can be layers too.",
    faq: [
      { q: "Can I blend two photos into one?", a: "Yes. Add the second photo as a layer, lower its opacity or pick a blend mode, and fade its edges with the layer mask." },
      { q: "Does the logo keep its transparency?", a: "Yes. A PNG or WebP logo keeps its see-through parts when placed over the photo." },
    ],
  },
  {
    slug: "remove-blemishes",
    tool: "retouch",
    group: "Retouch",
    title: "Remove blemishes from a photo",
    short: "Remove blemishes",
    why: "Clear spots, dust, scratches and small marks from a photo with a healing brush.",
    how: "Brush over a spot and the healing brush covers it with nearby texture that matches its colour, so the patch blends in. Set the brush size and how soft its edge is, and paint as many strokes as you need; each one can be undone.",
    preset: { brush: "heal" },
    faq: [{ q: "Does it work on skin?", a: "Yes. The heal brush is made for small blemishes on skin, dust on scans and specks on product photos. For larger areas, the clone brush copies texture from a spot you choose." }],
  },
  {
    slug: "remove-objects",
    tool: "retouch",
    group: "Retouch",
    title: "Remove objects from a photo",
    short: "Remove objects",
    why: "Paint away a stranger, a sign, a wire or a stain, and AI fills in what was behind it.",
    how: "Paint over what should disappear with the AI erase brush. MI-GAN, an inpainting network, runs in your browser and redraws the area from its surroundings, so grass, walls, sky and patterns continue naturally. For full control, the clone brush copies another part of the picture and the heal brush blends small spots away.",
    preset: { brush: "erase" },
    faq: [
      { q: "Is the photo uploaded to an AI service?", a: "No. The model, about 28 MB, is downloaded from this site once and runs on your device. The photo never leaves it." },
      { q: "What if the fill doesn't look right?", a: "Undo it and paint again a little wider, so the brush covers the object's shadow too, or fix the rest with the clone brush. Large areas in busy scenes are the hardest; several smaller strokes often work better than one big one." },
    ],
  },
  {
    slug: "liquify",
    tool: "retouch",
    group: "Retouch",
    title: "Liquify a photo online",
    short: "Liquify",
    why: "Push, swell or pinch parts of a picture, like the liquify tool of a desktop photo editor.",
    how: "The push brush drags pixels along your stroke, bloat swells them out from the brush and pucker pulls them in. Brush size, softness and strength set how far they move. Every stroke can be undone.",
    preset: { brush: "push" },
    faq: [{ q: "Does it blur the photo?", a: "Pixels are moved and resampled smoothly, so the picture stays sharp outside the brush and soft only where it was stretched." }],
  },
  {
    slug: "change-color",
    tool: "wand",
    group: "Retouch",
    title: "Change a color in an image",
    short: "Change a colour",
    why: "Repaint an area of one colour, such as a wall, a sky or a logo, in any other colour.",
    how: "Click the area with the magic wand: it picks every touching pixel of a similar colour. Set how close a colour must be, grow or shrink the area, soften its edge, then fill it with a new colour, lighten, darken, desaturate or blur it. Each pick can be edited or removed later.",
    preset: { wandAction: "fill" },
    faq: [{ q: "Can I pick the same colour everywhere in the picture?", a: "Yes. Turn off Only touching colour to select that colour wherever it appears." }],
  },
  {
    slug: "remove-color",
    tool: "wand",
    group: "Retouch",
    title: "Remove a color from an image",
    short: "Remove a colour",
    why: "Make a white, black or coloured background transparent by clicking it.",
    how: "Click the colour to remove with the magic wand and the area turns transparent. Raise the tolerance to catch shades and soften the edge so no hard fringe remains, then save as PNG or WebP to keep the transparency. For photos with a busy background, the AI background remover works better.",
    preset: { wandAction: "delete" },
    faq: [
      { q: "How do I make a logo's white background transparent?", a: "Click the white with the magic wand, turn off Only touching colour so white inside letters goes too, and save as PNG." },
      { q: "Why does my JPG still have a background?", a: "JPG has no transparency. Save as PNG or WebP." },
    ],
  },
  {
    slug: "blur",
    tool: "blur",
    group: "Privacy",
    title: "Blur part of an image",
    short: "Blur image",
    why: "Hide faces, number plates, addresses and screen details before posting a picture.",
    how: "Drag boxes over what should not be seen. Each box is blurred, pixelated or filled with black, strong enough that the content can't be read back. The original pixels under the box are replaced, not covered, so nothing can be recovered from the saved file.",
    faq: [
      { q: "Can a blur be undone by someone else?", a: "Light blurs can sometimes be partly reversed. Strong blur, pixelation and solid fill replace the pixels so heavily that the content can't be recovered. For text and numbers, solid fill is the safest." },
      { q: "Is the photo uploaded?", a: "No. It is processed in your browser, which matters most for exactly the kind of picture you want to blur." },
    ],
  },
  {
    slug: "pixelate",
    tool: "blur",
    group: "Privacy",
    title: "Pixelate image",
    short: "Pixelate image",
    why: "Censor faces, plates or text with the classic mosaic effect.",
    how: "Drag boxes over the parts to hide and choose how coarse the mosaic is. Pixels inside each box are replaced by the average colour of large blocks, so the detail is gone from the saved file.",
    preset: { blurMode: "pixelate" },
    faq: [{ q: "Can I pixelate the whole picture?", a: "Yes. Draw a box over the entire image, or use one box per area you want to hide." }],
  },
  {
    slug: "remove-exif",
    tool: "metadata",
    group: "Privacy",
    title: "Remove EXIF data from photos",
    short: "Remove EXIF data",
    why: "Photos can reveal where they were taken, when, and with which phone. Strip that before sharing.",
    how: "AllConverter shows what each photo gives away, including GPS location, camera, date and editing software, then removes it without re-encoding the picture: JPG, PNG and WebP keep every pixel exactly as it was. The rotation is kept, so photos still open the right way up.",
    faq: [
      { q: "Does removing EXIF lower the quality?", a: "No. The metadata is cut out of the file and the image data is copied byte for byte, so the picture is identical." },
      { q: "Do social networks remove the location anyway?", a: "Most large ones do, but messaging apps sending files, email, cloud links and many forums keep it. Removing it yourself is the only way to be sure." },
      { q: "What is removed?", a: "EXIF (camera, settings, dates, GPS), XMP (editing history, often the location again), IPTC (captions, authors) and comments. The colour profile is kept, so colours look the same." },
    ],
  },
  {
    slug: "square",
    tool: "resize",
    group: "Size and shape",
    title: "Make image square without cropping",
    short: "Square image",
    why: "Fit a whole portrait or landscape photo into a square post without cutting anything off.",
    how: "The photo is placed in the middle of a square and the free space is filled with a blurred, enlarged copy of the picture, or with white, black or any colour. Pick a size such as 1080 by 1080 for Instagram.",
    preset: { resizeMode: "pad" },
    faq: [{ q: "Can I use a solid colour instead of blur?", a: "Yes. Choose white, black or any colour for the borders instead of the blurred background." }],
  },
];

export const imagePath = (p: ImagePage | null) => (p ? `/image/${p.slug}` : "/image");
export const findImagePage = (slug: string) => IMAGE_PAGES.find((p) => p.slug === slug) ?? null;
export const imageToolVerb = (id: ImageToolId) => IMAGE_TOOLS.find((t) => t.id === id)!.verb;

export const IMAGE_GROUPS: { title: ImageGroup; pages: ImagePage[] }[] = (["Size and shape", "Look", "Retouch", "Privacy"] as ImageGroup[]).map((title) => ({
  title,
  pages: IMAGE_PAGES.filter((p) => p.group === title),
}));

export function relatedImage(p: ImagePage, limit = 8): ImagePage[] {
  const same = IMAGE_PAGES.filter((o) => o.group === p.group && o !== p);
  const rest = IMAGE_PAGES.filter((o) => o.group !== p.group);
  return [...same, ...rest].slice(0, limit);
}
