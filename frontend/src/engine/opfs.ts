const ROOT = "allconverter-out";
const LOCK_PREFIX = "allconverter-opfs:";
// each tab writes into its own folder and holds a lock on it for as long as it lives
const TAB = typeof crypto !== "undefined" ? crypto.randomUUID() : "ssr";

let claimed: Promise<void> | null = null;

/** Workers share the tab's folder through its name; only the page holds the lock. */
function claimFolder(): Promise<void> {
  claimed ??= new Promise<void>((resolve) => {
    if (typeof navigator === "undefined" || !navigator.locks || typeof window === "undefined") return resolve();
    void navigator.locks.request(LOCK_PREFIX + TAB, () => {
      resolve();
      return new Promise<never>(() => {});
    });
  });
  return claimed;
}

async function tabDir(tab: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create: true });
    return await root.getDirectoryHandle(tab, { create: true });
  } catch {
    return null;
  }
}

/** A disk-backed sink so multi-gigabyte outputs never have to fit in memory. */
export async function opfsSink(tab: string = TAB): Promise<{ stream: WritableStream; finish: () => Promise<File> } | null> {
  const dir = await tabDir(tab);
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(crypto.randomUUID(), { create: true });
    const stream = await handle.createWritable();
    return { stream, finish: () => handle.getFile() };
  } catch {
    return null;
  }
}

/** The folder this tab owns, for workers that open their own sinks. */
export function tabFolder(): string {
  void claimFolder();
  return TAB;
}

/** Drops folders of tabs that are gone; results from a closed tab are unreachable anyway. */
export async function clearOpfs(): Promise<void> {
  // without web locks there is no way to tell a live tab from a closed one, so nothing is removed
  if (!navigator.locks) return;
  await claimFolder();
  try {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create: true });
    const held = new Set(((await navigator.locks.query()).held ?? []).map((l) => l.name));
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) {
      if (name !== TAB && !held.has(LOCK_PREFIX + name)) await root.removeEntry(name, { recursive: true }).catch(() => {});
    }
  } catch {
    // nothing stored yet, or no opfs in this browser
  }
}
