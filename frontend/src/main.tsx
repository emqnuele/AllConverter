import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App";
import "@fontsource-variable/outfit";
import "./styles/index.css";

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App path={location.pathname} />
  </StrictMode>
);

// production pages arrive prerendered; the dev server serves an empty shell
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);

if (import.meta.env.DEV) {
  void import("./state/store").then(({ useStore }) => Object.assign(window, { __store: useStore }));
}
