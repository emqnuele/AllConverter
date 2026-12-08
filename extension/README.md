# AllConverter browser extension

Right-click any picture on any page and choose **Save image as → JPG, PNG or WebP**. The picture is converted inside the browser, so it is never uploaded, not even to AllConverter. It fixes the everyday "the WebP won't open" problem in one click.

- Works with WebP, AVIF, PNG, JPG, GIF (first frame), BMP and SVG pictures, including pictures behind a login and `blob:` pictures made by the page.
- JPG gets a white background where the picture was transparent.
- The toolbar button opens [AllConverter](https://allconverter.emqnuele.dev) for every other format and tool.

## Install for development

- **Chrome, Edge, Brave:** open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick this folder.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `manifest.json`.

## Package for the stores

```bash
node frontend/scripts/pack-extension.mjs
```

writes `extension-chrome.zip` (Chrome Web Store, also for Edge) and `extension-firefox.zip` (Firefox Add-ons) at the repository root, each with only the background and permissions that browser accepts.

## Permissions

- `contextMenus` for the menu, `downloads` to save the file.
- `<all_urls>`, `scripting` and `activeTab` to read the picture you clicked, wherever it is.
- `offscreen` (Chrome) to draw SVG pictures, which a service worker cannot decode. Firefox draws them in its background page and its package leaves this permission out.
