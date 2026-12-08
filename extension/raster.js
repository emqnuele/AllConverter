// draws a picture a worker cannot decode on its own (svg) and gives it back as a png data url;
// chrome runs it in the offscreen page, firefox in its background page, which has a document
export function rasterize(dataUrl) {
  return new Promise((resolve) => {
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
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
