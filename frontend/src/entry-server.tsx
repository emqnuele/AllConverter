import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import App from "./App";

export { ALL_ROUTES, routePath, parseRoute, PAIRS, SITE_URL, markdownPath, metaFor, name, pairPath } from "./seo/catalog";
export { COMPRESS_PAGES, compressPath, compressTitle } from "./seo/compress";
export { PDF_PAGES, pdfToolPath } from "./seo/pdf";
export { AI_PAGES, aiPath } from "./seo/ai";
export { IMAGE_PAGES, imagePath } from "./seo/image";
export { VIDEO_PAGES, videoPath } from "./seo/video";
export { MOCKUP_PAGES, mockupPath } from "./seo/mockup";
export { CHANGELOG } from "./seo/changelog";
export { headTags } from "./seo/head";

export function render(path: string): string {
  return renderToString(
    <StrictMode>
      <App path={path} />
    </StrictMode>,
  );
}
