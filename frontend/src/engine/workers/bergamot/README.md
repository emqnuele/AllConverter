Firefox's on-device translation engine (Bergamot, Marian compiled to wasm), MPL-2.0, see LICENSE.

- `bergamot-translator.js` is Firefox's `toolkit/components/translations/bergamot-translator/bergamot-translator.js`
  (release v0.6.0) with two changes so it runs as a module: `export { loadBergamot };` added at the end, and
  `var global_object = this;` in `exportAsmFunctions` made `globalThis` (a module has no top-level `this`).
- `bergamot-translator.wasm` is the `bergamot-translator` 4.0 record of Firefox's `translations-wasm-v2`
  Remote Settings collection, decompressed (sha256 f38ef807636a7c994afedaab7ff8ffe0d590d21897f05139f747b80fd7bbe926).

The language models are not here: the worker takes the 3.x records of `translations-models-v2` through
`/api/translations` (app/routes/translations.py), which mirrors them from Mozilla's CDN, since that CDN refuses Chrome.
When updating, take the glue and the wasm from the same Firefox release and bump `MODEL_MAJOR` in `translate.worker.ts` to match.
