import { rasterize } from "./raster.js";

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "rasterize") return false;
  void rasterize(msg.dataUrl).then(reply);
  return true;
});
