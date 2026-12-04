import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import App from "./App";

export { ALL_ROUTES, routePath, parseRoute, PAIRS, SITE_URL, metaFor, name, pairPath } from "./seo/catalog";
export { headTags } from "./seo/head";

export function render(path: string): string {
  return renderToString(
    <StrictMode>
      <App path={path} />
    </StrictMode>,
  );
}
