// the parts of firefox's bergamot build that the translate worker uses

interface Deletable {
  delete(): void;
}

export interface AlignedMemory extends Deletable {
  getByteArrayView(): Uint8Array;
  size(): number;
}

export interface Vector<T> extends Deletable {
  push_back(v: T): void;
  size(): number;
  get(i: number): T;
}

export interface Response extends Deletable {
  getTranslatedText(): string;
}

export type TranslationModel = Deletable;

export interface BlockingService extends Deletable {
  translate(model: TranslationModel, messages: Vector<string>, options: Vector<ResponseOptions>): Vector<Response>;
  translateViaPivoting(first: TranslationModel, second: TranslationModel, messages: Vector<string>, options: Vector<ResponseOptions>): Vector<Response>;
}

export interface ResponseOptions {
  qualityScores: boolean;
  alignment: boolean;
  html: boolean;
}

export interface Bergamot {
  AlignedMemory: new (size: number, alignment: number) => AlignedMemory;
  AlignedMemoryList: new () => Vector<AlignedMemory>;
  VectorString: new () => Vector<string>;
  VectorResponseOptions: new () => Vector<ResponseOptions>;
  BlockingService: new (opts: { cacheSize: number }) => BlockingService;
  TranslationModel: new (from: string, to: string, config: string, model: AlignedMemory, lex: AlignedMemory | null, vocabs: Vector<AlignedMemory>, quality: null) => TranslationModel;
}

export interface BergamotModule {
  wasmBinary: ArrayBuffer;
  INITIAL_MEMORY?: number;
  print?(text: string): void;
  printErr?(text: string): void;
  onAbort?(what: unknown): void;
  onRuntimeInitialized?(): void;
}

export function loadBergamot(module: BergamotModule): Bergamot;
