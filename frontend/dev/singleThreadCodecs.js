// the dev server can't start the codecs' own thread workers, so jobs would wait forever; production keeps the threads
export * from "../node_modules/wasm-feature-detect/dist/esm/index.js";
export const threads = async () => false;
