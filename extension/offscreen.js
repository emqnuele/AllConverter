// draws a picture the service worker cannot decode on its own (svg) and hands it back as a png
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "rasterize") return false;
  const img = new Image();
  img.onload = () => {
    // an svg without a size of its own is drawn at 1024 pixels
    const w = img.naturalWidth || 1024;
    const h = img.naturalHeight || 1024;
    const k = Math.max(1, 1024 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    reply(c.toDataURL("image/png"));
  };
  img.onerror = () => reply(null);
  img.src = msg.dataUrl;
  return true;
});
