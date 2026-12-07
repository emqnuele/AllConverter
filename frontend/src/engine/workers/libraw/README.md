LibRaw compiled to WebAssembly, from [libraw-wasm](https://github.com/ybouane/LibRaw-Wasm) 1.6.0 (ISC; LibRaw itself
is LGPL-2.1 or CDDL-1.0), for camera RAW files: DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2 and the rest LibRaw reads.

- `libraw.js` is the package's `dist/libraw.js` (sha256 e23952fca5b268550af1f84619af5c0c035e5db3bde0e4d5a20300f1614a9487)
  rewritten by `scripts/vendor-libraw.mjs`: embind built two helpers from strings with `new Function`, which the site's
  content security policy refuses, so they are closures that do the same.
- `libraw.wasm` is the package's `dist/libraw.wasm` unchanged (sha256 8947f7e668e488461c3e9defe7007583aa8477b4886aa603b36b407f2f0846ff).

The build uses threads, so it needs shared memory, which a cross-origin isolated page has. Where it can't start,
`raster.ts` falls back to the full size JPEG preview every camera stores inside the RAW file.
