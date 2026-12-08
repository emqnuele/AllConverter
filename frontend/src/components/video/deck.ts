import { byTape, fileTime, reelAt, tapeTime, type Reel } from "@/engine/videoReels";

/**
 * Plays the tape: one hidden player per file, and the one under the playhead is the one heard and drawn.
 * It reads and seeks in tape seconds, so the editor drives it like a single video element.
 */
export class Deck {
  private els = new Map<string, HTMLVideoElement>();
  private reels: Reel[] = [];
  private reel: Reel | null = null;
  private t = 0;
  private rate = 1;
  private pitch = true;
  paused = true;
  /** a frame of some file became ready, or playing started or stopped */
  onChange: () => void = () => {};
  onPlayState: (playing: boolean) => void = () => {};
  /** a player was made, so the page can route its sound */
  onElement: (el: HTMLVideoElement) => void = () => {};

  constructor(private host: HTMLElement) {}

  /** the pool's files by id, as object urls */
  setMedia(urls: Record<string, string>) {
    for (const [id, el] of this.els) {
      if (urls[id] === el.src) continue;
      el.pause();
      el.remove();
      this.els.delete(id);
    }
    for (const [id, url] of Object.entries(urls)) {
      if (this.els.has(id)) continue;
      const el = document.createElement("video");
      el.playsInline = true;
      el.preload = "auto";
      el.src = url;
      const mark = () => this.onChange();
      el.addEventListener("seeked", mark);
      el.addEventListener("loadeddata", mark);
      this.host.appendChild(el);
      this.els.set(id, el);
      this.onElement(el);
    }
    this.seek(this.t);
  }

  setReels(reels: Reel[]) {
    this.reels = byTape(reels);
    this.seek(this.currentTime);
  }

  /** the player under the playhead, for drawing its frame */
  get element(): HTMLVideoElement | null {
    return this.reel ? (this.els.get(this.reel.media) ?? null) : null;
  }

  get readyState(): number {
    return this.element?.readyState ?? 0;
  }

  get currentTime(): number {
    const el = this.element;
    return this.reel && el ? tapeTime(this.reel, el.currentTime) : this.t;
  }

  set currentTime(v: number) {
    this.seek(v);
  }

  set playbackRate(v: number) {
    this.rate = v;
    const el = this.element;
    if (el && el.playbackRate !== v) el.playbackRate = v;
  }

  set preservesPitch(v: boolean) {
    this.pitch = v;
    const el = this.element as (HTMLVideoElement & { preservesPitch: boolean }) | null;
    if (el && el.preservesPitch !== v) el.preservesPitch = v;
  }

  private seek(v: number) {
    this.t = v;
    const r = reelAt(this.reels, v) ?? null;
    const before = this.element;
    this.reel = r;
    const el = this.element;
    if (before && before !== el) before.pause();
    if (!r || !el) return;
    const ft = Math.max(0, fileTime(r, v));
    if (Math.abs(el.currentTime - ft) > 0.001) el.currentTime = ft;
    el.playbackRate = this.rate;
    (el as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = this.pitch;
    if (!this.paused && el.paused) void el.play().catch(() => {});
    this.onChange();
  }

  async play() {
    if (!this.paused) return;
    this.paused = false;
    this.seek(this.currentTime);
    this.onPlayState(true);
    await this.element?.play().catch(() => {});
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.element?.pause();
    this.onPlayState(false);
  }

  /** Called every frame while playing: past the end of a reel, the next one takes over. */
  tick() {
    const r = this.reel;
    const el = this.element;
    if (this.paused || !r || !el) return;
    const end = r.from + r.dur;
    if (el.currentTime < end - 0.02 && !el.ended) return;
    const next = this.reels[this.reels.indexOf(r) + 1];
    if (next) this.seek(next.at);
    else {
      this.t = r.at + r.dur;
      this.pause();
    }
  }

  dispose() {
    for (const el of this.els.values()) {
      el.pause();
      el.remove();
    }
    this.els.clear();
  }
}
