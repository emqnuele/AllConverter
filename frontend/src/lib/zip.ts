import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { opfsSink } from "@/engine/opfs";

export interface ZipEntry {
  name: string;
  blob: Blob;
}

const ALREADY_COMPRESSED = /\.(jpe?g|png|webp|avif|gif|mp4|mov|mkv|webm|mp3|m4a|aac|opus|ogg|flac|zip|docx|xlsx|pptx|odt|ods|pdf|heic)$/i;

/**
 * Streams entries into a zip. The archive is written to the origin private file system
 * when the browser allows it, so a batch of large videos never has to fit in memory.
 */
export async function zipBlobs(entries: ZipEntry[], onProgress?: (pct: number) => void): Promise<Blob> {
  const sink = await opfsSink();
  const writer = sink?.stream.getWriter();
  const parts: Uint8Array[] = [];
  let failure: unknown = null;
  let writes: Promise<void> = Promise.resolve();
  const zip = new Zip((err, chunk) => {
    if (err) failure = err;
    else if (writer) writes = writes.then(() => writer.write(chunk));
    else parts.push(chunk);
  });

  const used = new Set<string>();
  const total = entries.reduce((n, e) => n + e.blob.size, 0) || 1;
  let done = 0;
  try {
    for (const entry of entries) {
      let name = entry.name;
      for (let i = 2; used.has(name); i++) name = entry.name.replace(/(\.[^.]+)?$/, ` (${i})$1`);
      used.add(name);
      // deflating media wastes cpu for ~0% gain, so those are stored as-is
      const file = ALREADY_COMPRESSED.test(name) ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
      zip.add(file);
      const reader = entry.blob.stream().getReader();
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        file.push(value);
        // waiting on the disk keeps memory flat however large the batch is
        await writes;
        if (failure) throw failure;
        done += value.length;
        onProgress?.(done / total);
      }
      file.push(new Uint8Array(0), true);
    }
    zip.end();
    await writes;
    if (failure) throw failure;
    if (writer && sink) {
      await writer.close();
      return await sink.finish();
    }
    return new Blob(parts as BlobPart[], { type: "application/zip" });
  } catch (e) {
    await writer?.abort().catch(() => {});
    throw e;
  }
}
