async function readEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
    return;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns batches of at most 100 entries
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      await Promise.all(batch.map((e) => readEntry(e, out)));
    }
  }
}

/** Every file in a drop, walking into dropped folders. */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].map((i) => (i.kind === "file" ? i.webkitGetAsEntry?.() : null)).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return [...dt.files];
  const out: File[] = [];
  await Promise.all(entries.map((e) => readEntry(e, out)));
  return out.filter((f) => !f.name.startsWith("."));
}

/** Pasted screenshots arrive unnamed; give them a usable name. */
export function filesFromClipboard(e: ClipboardEvent): File[] {
  const files = [...(e.clipboardData?.files ?? [])];
  return files.map((f) =>
    f.name && f.name !== "image.png" ? f : new File([f], `pasted-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${f.type.split("/")[1] ?? "png"}`, { type: f.type }),
  );
}
