/// <reference types="vite/client" />
declare module "gifenc";
declare module "mammoth/mammoth.browser.js" {
  const mammoth: unknown;
  export default mammoth;
}

declare module "fonteditor-core/lib/ttf/otf2ttfobject" {
  const otf2ttfobject: (buffer: ArrayBuffer, options: object) => object;
  export default otf2ttfobject;
}
declare module "fonteditor-core/lib/ttf/ttfwriter" {
  export default class TTFWriter {
    constructor(options?: { writeZeroContoursGlyfData?: boolean });
    write(ttf: object): ArrayBuffer;
  }
}

declare module "libarchive.js/src/webworker/wasm-module.js" {
  export interface LibArchiveModule {
    runCode: Record<string, (...args: unknown[]) => unknown>;
    HEAPU8: Uint8Array;
  }
  export function getWasmModule(cb: (module: LibArchiveModule) => void): void;
}
declare module "libarchive.js/src/webworker/archive-reader.js" {
  import type { LibArchiveModule } from "libarchive.js/src/webworker/wasm-module.js";
  export interface RawEntry {
    path: string;
    size: number;
    type: "FILE" | "DIR" | "SYMBOLIC_LINK" | "SOCKET" | "CHARACTER_DEVICE" | "BLOCK_DEVICE" | "NAMED_PIPE" | undefined;
    lastModified: number;
    fileData?: Uint8Array;
  }
  export class ArchiveReader {
    constructor(module: LibArchiveModule);
    open(file: Blob): Promise<void>;
    close(): void;
    setPassphrase(passphrase: string): void;
    hasEncryptedData(): boolean | null;
    entries(skipExtraction?: boolean, except?: string | null): Generator<RawEntry>;
  }
}
