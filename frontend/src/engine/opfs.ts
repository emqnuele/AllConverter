const DIR = "allconverter-out";

async function outDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(DIR, { create: true });
  } catch {
    return null;
  }
}

/** A disk-backed sink so multi-gigabyte outputs never have to fit in memory. */
export async function opfsSink(): Promise<{ stream: WritableStream; finish: () => Promise<File> } | null> {
  const dir = await outDir();
  if (!dir) return null;
  try {
    const handle = await dir.getFileHandle(crypto.randomUUID(), { create: true });
    const stream = await handle.createWritable();
    return {
      stream,
      finish: async () => handle.getFile(),
    };
  } catch {
    return null;
  }
}

/** Results from earlier visits are unreachable once the page reloads, so they are dropped. */
export async function clearOpfs(): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(DIR, { recursive: true });
  } catch {
    // nothing stored yet
  }
}
