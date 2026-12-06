import { SITE_NAME, SITE_URL, jsonLd, markdownPath, metaFor, type Route } from "./catalog";

const OG_IMAGE = `${SITE_URL}/og-image.png`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function fields(r: Route) {
  const m = metaFor(r);
  const url = SITE_URL + m.path;
  return { m, url, index: r.kind !== "notfound" };
}

/** Head markup written into each prerendered page. */
export function headTags(r: Route): string {
  const { m, url, index } = fields(r);
  const ld = jsonLd(r)
    .map((o) => `<script type="application/ld+json" data-ld>${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`)
    .join("\n    ");
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    `<meta name="robots" content="${index ? "index, follow, max-snippet:-1, max-image-preview:large" : "noindex"}" />`,
    index ? `<link rel="canonical" href="${url}" />` : "",
    index ? `<link rel="alternate" type="text/markdown" href="${SITE_URL}${markdownPath(m.path)}" title="${esc(m.h1)} as Markdown" />` : "",
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="AllConverter, a file converter that runs in your browser" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${OG_IMAGE}" />`,
    ld,
  ]
    .filter(Boolean)
    .join("\n    ");
}

function setMeta(selector: string, attr: string, key: string, value: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.append(el);
  }
  el.content = value;
}

/** Keeps the head in step with client-side navigation, matching what the prerenderer wrote. */
export function applyHead(r: Route) {
  const { m, url, index } = fields(r);
  document.title = m.title;
  setMeta('meta[name="description"]', "name", "description", m.description);
  setMeta('meta[name="robots"]', "name", "robots", index ? "index, follow, max-snippet:-1, max-image-preview:large" : "noindex");
  setMeta('meta[property="og:url"]', "property", "og:url", url);
  setMeta('meta[property="og:title"]', "property", "og:title", m.title);
  setMeta('meta[property="og:description"]', "property", "og:description", m.description);
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", m.title);
  setMeta('meta[name="twitter:description"]', "name", "twitter:description", m.description);
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (index) {
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = url;
  } else canonical?.remove();
  let alternate = document.head.querySelector<HTMLLinkElement>('link[rel="alternate"][type="text/markdown"]');
  if (index) {
    if (!alternate) {
      alternate = document.createElement("link");
      alternate.rel = "alternate";
      alternate.type = "text/markdown";
      document.head.append(alternate);
    }
    alternate.href = SITE_URL + markdownPath(m.path);
    alternate.title = `${m.h1} as Markdown`;
  } else alternate?.remove();
  document.head.querySelectorAll("script[data-ld]").forEach((s) => s.remove());
  for (const o of jsonLd(r)) {
    const s = document.createElement("script");
    s.type = "application/ld+json";
    s.dataset.ld = "";
    s.textContent = JSON.stringify(o);
    document.head.append(s);
  }
}
