import * as Comlink from "comlink";
import { editPacker } from "@/engine/editWire";
import type { ImageEdit, RenderStage } from "@/engine/imageEdit";
import type { PreviewApi, PreviewFrame } from "@/engine/workers/preview.worker";

interface Job {
  edit: ImageEdit;
  stage: RenderStage;
  quick: boolean;
  done(frame: PreviewFrame): void;
}

/**
 * The preview worker with one frame in flight at most: while it draws, only the newest request waits,
 * so a fast slider never queues up frames nobody will see.
 */
function createPreviewRenderer() {
  const worker = new Worker(new URL("../../engine/workers/preview.worker.ts", import.meta.url), { type: "module" });
  const api = Comlink.wrap<PreviewApi>(worker);
  let pack = editPacker();
  let want: Job | null = null;
  let running = false;
  // frames asked for before the picture changed are thrown away
  let generation = 0;
  let ready: Promise<unknown> = Promise.resolve();

  const pump = async () => {
    running = true;
    while (want) {
      const job = want;
      want = null;
      await ready;
      const gen = generation;
      try {
        const frame = await api.render(pack(job.edit), job.stage, job.quick);
        if (!frame) continue;
        if (gen === generation) job.done(frame);
        else frame.bitmap.close();
      } catch {
        pack = editPacker();
        await api.reset().catch(() => {});
      }
    }
    running = false;
  };

  const copy = (b: ImageBitmap) => createImageBitmap(b);

  return {
    open(bitmap: ImageBitmap, fullW: number, fullH: number) {
      const gen = ++generation;
      const before = ready;
      ready = copy(bitmap)
        .then(async (b) => {
          await before;
          // a later open or release wins; this copy is no longer wanted
          if (gen !== generation) return b.close();
          await api.open(Comlink.transfer(b, [b]), fullW, fullH);
        })
        .catch(() => {});
      return ready;
    },
    async setSmall(bitmap: ImageBitmap | null) {
      const gen = generation;
      const b = bitmap && (await copy(bitmap));
      await ready;
      if (gen !== generation) return b?.close();
      await api.setSmall(b ? Comlink.transfer(b, [b]) : null);
    },
    /** these take ownership of the bitmaps */
    setLogo: (b: ImageBitmap | null) => api.setLogo(b ? Comlink.transfer(b, [b]) : null),
    setMatte: (b: ImageBitmap | null) => api.setMatte(b ? Comlink.transfer(b, [b]) : null),
    setAssets: (all: Record<string, ImageBitmap>) => api.setAssets(Comlink.transfer(all, Object.values(all))),
    render(job: Job) {
      want = job;
      if (!running) void pump();
    },
    /** lets go of the pictures, for when the editor closes; the worker stays for the next one */
    release() {
      want = null;
      generation++;
      pack = editPacker();
      ready = api.clear().catch(() => {});
    },
  };
}

let shared: ReturnType<typeof createPreviewRenderer> | null = null;

/** One worker for the page: the editor can unmount and mount again, and the worker outlives it. */
export const previewRenderer = () => (shared ??= createPreviewRenderer());

export type PreviewRenderer = ReturnType<typeof createPreviewRenderer>;
