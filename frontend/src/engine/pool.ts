import * as Comlink from "comlink";
import { Cancelled } from "./types";

interface Slot<T> {
  worker: Worker;
  api: Comlink.Remote<T>;
  busy: boolean;
}

interface Waiter<T> {
  resolve: (slot: Slot<T>) => void;
  signal?: AbortSignal;
}

/**
 * A lazily grown set of workers for one engine. Cancelling a task terminates its
 * worker outright: codecs in wasm cannot be interrupted any other way.
 */
export class WorkerPool<T> {
  private slots: Slot<T>[] = [];
  private queue: Waiter<T>[] = [];

  constructor(
    private readonly create: () => Worker,
    private readonly size: number,
  ) {}

  async run<R>(task: (api: Comlink.Remote<T>) => Promise<R>, signal?: AbortSignal): Promise<R> {
    if (signal?.aborted) throw new Cancelled();
    const slot = await this.acquire(signal);
    const onAbort = () => this.kill(slot);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const result = await Promise.race([
        task(slot.api),
        new Promise<never>((_, reject) => signal?.addEventListener("abort", () => reject(new Cancelled()), { once: true })),
      ]);
      return result;
    } finally {
      signal?.removeEventListener("abort", onAbort);
      this.release(slot);
    }
  }

  private spawn(): Slot<T> {
    const worker = this.create();
    const slot: Slot<T> = { worker, api: Comlink.wrap<T>(worker), busy: false };
    this.slots.push(slot);
    return slot;
  }

  private acquire(signal?: AbortSignal): Promise<Slot<T>> {
    const free = this.slots.find((s) => !s.busy) ?? (this.slots.length < this.size ? this.spawn() : null);
    if (free) {
      free.busy = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve, reject) => {
      const waiter: Waiter<T> = { resolve, signal };
      this.queue.push(waiter);
      signal?.addEventListener(
        "abort",
        () => {
          this.queue = this.queue.filter((w) => w !== waiter);
          reject(new Cancelled());
        },
        { once: true },
      );
    });
  }

  private release(slot: Slot<T>) {
    if (!this.slots.includes(slot)) {
      // the slot was killed; hand a fresh worker to whoever waits
      const next = this.queue.shift();
      if (next) {
        const fresh = this.spawn();
        fresh.busy = true;
        next.resolve(fresh);
      }
      return;
    }
    const next = this.queue.shift();
    if (next) next.resolve(slot);
    else slot.busy = false;
  }

  private kill(slot: Slot<T>) {
    slot.worker.terminate();
    this.slots = this.slots.filter((s) => s !== slot);
  }
}
