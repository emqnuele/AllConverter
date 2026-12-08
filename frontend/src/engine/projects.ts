// the editors' work survives a reload: plain state goes to indexeddb, the files it points at to their own opfs folder

export type ProjectKind = "mockup" | "image" | "video";

/** what a saved blob turns into inside the stored state */
interface BlobRef {
  __blob: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
}

interface Record_ {
  kind: ProjectKind;
  at: number;
  state: unknown;
}

export type SaveStatus = "saved" | "pending" | "saving" | "failed";

const DB = "allconverter";
const PROJECTS = "projects";
const BLOBS = "blobs";
// kept apart from the per-tab output folders, which are swept on every visit
const ROOT = "allconverter-projects";
const DELAY = 800;

const isBrowser = typeof window !== "undefined" && typeof indexedDB !== "undefined";

let dbOpen: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbOpen ??= new Promise((ok, bad) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(PROJECTS, { keyPath: "kind" });
      req.result.createObjectStore(BLOBS);
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => bad(req.error);
  });
  return dbOpen;
}

async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((ok, bad) => {
    const t = d.transaction(store, mode);
    const req = f(t.objectStore(store));
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = () => bad(t.error);
    t.onabort = () => bad(t.error ?? new Error("The save was interrupted."));
  });
}

// the same blob keeps one key for as long as the page lives, so a big video is copied once, not on every save
const keys = new WeakMap<Blob, string>();
const keyOf = (b: Blob) => {
  let k = keys.get(b);
  if (!k) keys.set(b, (k = crypto.randomUUID()));
  return k;
};

const isRef = (v: unknown): v is BlobRef => typeof v === "object" && v !== null && typeof (v as BlobRef).__blob === "string";

/** Swaps every blob in plain data for a reference, collecting the blobs. */
function pack(v: unknown, out: Map<string, Blob>): unknown {
  if (v instanceof Blob) {
    const k = keyOf(v);
    out.set(k, v);
    return { __blob: k, name: v instanceof File ? v.name : "", type: v.type, size: v.size, lastModified: v instanceof File ? v.lastModified : 0 } satisfies BlobRef;
  }
  if (Array.isArray(v)) return v.map((x) => pack(x, out));
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x, out)]));
  }
  return v;
}

/** The reverse of pack; a reference whose file is gone becomes null. */
function unpack(v: unknown, files: Map<string, File>): unknown {
  if (isRef(v)) return files.get(v.__blob) ?? null;
  if (Array.isArray(v)) return v.map((x) => unpack(x, files));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x, files)]));
  return v;
}

function refsOf(v: unknown, out: BlobRef[] = []): BlobRef[] {
  if (isRef(v)) out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => refsOf(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => refsOf(x, out));
  return out;
}

async function folder(kind: ProjectKind): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create: true });
    const dir = await root.getDirectoryHandle(kind, { create: true });
    // safari before 18.4 has opfs without writable streams; those browsers keep the files in indexeddb instead
    const probe = await dir.getFileHandle(".probe", { create: true });
    if (typeof (probe as FileSystemFileHandle & { createWritable?: unknown }).createWritable !== "function") return null;
    return dir;
  } catch {
    return null;
  }
}

async function names(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const out: string[] = [];
  for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) out.push(name);
  return out;
}

async function writeFiles(kind: ProjectKind, blobs: Map<string, Blob>): Promise<void> {
  const dir = await folder(kind);
  const prefix = `${kind}/`;
  if (dir) {
    for (const [k, b] of blobs) {
      const have = await dir
        .getFileHandle(k)
        .then((h) => h.getFile())
        .catch(() => null);
      if (have?.size === b.size) continue;
      const w = await (await dir.getFileHandle(k, { create: true })).createWritable();
      try {
        await w.write(b);
        await w.close();
      } catch (e) {
        await w.abort().catch(() => {});
        throw e;
      }
    }
    return;
  }
  const stored = ((await tx(BLOBS, "readonly", (s) => s.getAllKeys())) ?? []) as string[];
  for (const [k, b] of blobs) if (!stored.includes(prefix + k)) await tx(BLOBS, "readwrite", (s) => void s.put(b, prefix + k));
}

/** Removes the files the saved state no longer points at; only ever run once that state is written. */
async function pruneFiles(kind: ProjectKind, keep: Map<string, Blob>): Promise<void> {
  const dir = await folder(kind);
  if (dir) {
    for (const name of await names(dir)) if (name !== ".probe" && !keep.has(name)) await dir.removeEntry(name).catch(() => {});
    return;
  }
  const prefix = `${kind}/`;
  const stored = ((await tx(BLOBS, "readonly", (s) => s.getAllKeys())) ?? []) as string[];
  for (const name of stored) if (name.startsWith(prefix) && !keep.has(name.slice(prefix.length))) await tx(BLOBS, "readwrite", (s) => void s.delete(name));
}

async function readFile(kind: ProjectKind, dir: FileSystemDirectoryHandle | null, ref: BlobRef): Promise<File | null> {
  let blob: Blob | null | undefined;
  if (dir) blob = await dir.getFileHandle(ref.__blob).then((h) => h.getFile(), () => null);
  blob ??= (await tx<Blob>(BLOBS, "readonly", (s) => s.get(`${kind}/${ref.__blob}`)).catch(() => undefined)) ?? null;
  // a copy cut short by a closed tab is worse than none
  if (!blob || blob.size !== ref.size) return null;
  const file = new File([blob], ref.name || "file", { type: ref.type, lastModified: ref.lastModified || Date.now() });
  keys.set(file, ref.__blob);
  return file;
}

/** two tabs saving the same editor take turns, so one never deletes the files of the state the other just wrote */
function locked<T>(kind: ProjectKind, f: () => Promise<T>): Promise<T> {
  if (!navigator.locks) return f();
  return navigator.locks.request(`allconverter-project:${kind}`, f) as Promise<T>;
}

export async function loadProject<T>(kind: ProjectKind): Promise<{ state: T; at: number } | null> {
  if (!isBrowser) return null;
  try {
    return await locked(kind, async () => {
      const rec = (await tx<Record_>(PROJECTS, "readonly", (s) => s.get(kind))) ?? null;
      if (!rec) return null;
      const dir = await folder(kind);
      const files = new Map<string, File>();
      for (const ref of refsOf(rec.state)) {
        const f = await readFile(kind, dir, ref);
        if (f) files.set(ref.__blob, f);
      }
      return { state: unpack(rec.state, files) as T, at: rec.at };
    });
  } catch {
    return null;
  }
}

export async function hasProject(kind: ProjectKind): Promise<boolean> {
  if (!isBrowser) return false;
  try {
    return Boolean(await tx(PROJECTS, "readonly", (s) => s.getKey(kind)));
  } catch {
    return false;
  }
}

async function write(kind: ProjectKind, state: unknown): Promise<void> {
  await locked(kind, async () => {
    if (state === null) {
      await tx(PROJECTS, "readwrite", (s) => void s.delete(kind));
      await pruneFiles(kind, new Map());
      return;
    }
    const blobs = new Map<string, Blob>();
    const packed = pack(state, blobs);
    // new files first and old ones last, so a tab closed halfway never leaves a stored state pointing at a missing file
    await writeFiles(kind, blobs);
    await tx(PROJECTS, "readwrite", (s) => void s.put({ kind, at: Date.now(), state: packed } satisfies Record_));
    await pruneFiles(kind, blobs);
  });
}

const status: Record<ProjectKind, SaveStatus> = { mockup: "saved", image: "saved", video: "saved" };
const statusSubs = new Set<() => void>();
const setStatus = (kind: ProjectKind, s: SaveStatus) => {
  status[kind] = s;
  statusSubs.forEach((f) => f());
};
export const saveStatus = (kind: ProjectKind) => status[kind];
export function onSaveStatus(f: () => void) {
  statusSubs.add(f);
  return () => void statusSubs.delete(f);
}

const flushers = new Set<() => void>();
const cancels: Partial<Record<ProjectKind, () => void>> = {};
const forcers: Partial<Record<ProjectKind, () => void>> = {};

/** Saves the editor's work now, changed or not; resolves once it is written, false when it could not be. */
export function saveNow(kind: ProjectKind): Promise<boolean> {
  const force = forcers[kind];
  if (!force) return Promise.resolve(false);
  return new Promise((done) => {
    const off = onSaveStatus(() => {
      if (status[kind] === "saved" || status[kind] === "failed") {
        off();
        done(status[kind] === "saved");
      }
    });
    force();
  });
}

/** Removes the saved project now, dropping a save that was about to happen. */
export async function dropProject(kind: ProjectKind): Promise<void> {
  if (!isBrowser) return;
  cancels[kind]?.();
  setStatus(kind, "saving");
  try {
    await write(kind, null);
    setStatus(kind, "saved");
  } catch {
    setStatus(kind, "failed");
  }
}

/**
 * Saves what `snapshot` returns a moment after the editor stops changing; null means there is nothing to keep
 * and the saved project is removed, undefined leaves the saved project as it is. Returns a function that saves straight away.
 */
export function autosave<S>(kind: ProjectKind, subscribe: (f: (s: S, prev: S) => void) => () => void, snapshot: () => unknown, changed: (s: S, prev: S) => boolean): () => void {
  if (!isBrowser) return () => {};
  let timer = 0;
  let running: Promise<void> = Promise.resolve();
  let again = false;

  const run = () => {
    window.clearTimeout(timer);
    timer = 0;
    if (status[kind] === "saving") {
      again = true;
      return;
    }
    const snap = snapshot();
    if (snap === undefined) {
      setStatus(kind, "saved");
      return;
    }
    setStatus(kind, "saving");
    running = write(kind, snap).then(
      () => setStatus(kind, again ? "pending" : "saved"),
      () => setStatus(kind, "failed"),
    );
    void running.then(() => {
      if (again) {
        again = false;
        run();
      }
    });
  };

  subscribe((s, prev) => {
    if (!changed(s, prev)) return;
    if (status[kind] !== "saving") setStatus(kind, "pending");
    else again = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(run, DELAY);
  });
  const flush = () => {
    if (timer) run();
  };
  flushers.add(flush);
  forcers[kind] = run;
  cancels[kind] = () => {
    window.clearTimeout(timer);
    timer = 0;
    again = false;
  };
  return flush;
}

if (isBrowser) {
  // a phone may kill a hidden tab without any unload event, so the last change is written when the page goes away
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushers.forEach((f) => f());
  });
  window.addEventListener("beforeunload", (e) => {
    flushers.forEach((f) => f());
    if (Object.values(status).some((s) => s !== "saved")) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}

/** The highest number used in ids such as "img12" or "g7", so ids made after a restore never repeat old ones. */
export function highestId(state: unknown): number {
  let n = 0;
  for (const m of JSON.stringify(state).matchAll(/"[a-z]{1,3}(\d{1,9})"/g)) n = Math.max(n, Number(m[1]));
  return n;
}
