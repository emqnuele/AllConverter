import { create } from "zustand";
import { LAYOUTS, applyLayout, newItem, newSlide, newText, ratioOf, uid, type Layout } from "@/engine/mockup/defaults";
import { recipe } from "@/engine/mockup/recipes";
import type { MockupPreset } from "@/seo/mockup";
import type { Item, Shape, Slide, TextItem } from "@/engine/mockup/types";
import { addMedia, allMedia } from "@/engine/mockup/media";
import { autosave, loadProject } from "@/engine/projects";

export type MockupTool = "device" | "angle" | "layout" | "backdrop" | "scene" | "text" | "motion";

interface Snapshot {
  slides: Slide[];
  active: string;
}

interface State extends Snapshot {
  tool: MockupTool;
  /** the item or text being edited */
  selected: string | null;
  past: Snapshot[];
  future: Snapshot[];
  /** the clip's playhead in seconds, and whether it runs */
  time: number;
  playing: boolean;
  /** play every slide back to back, as the one-video export will; the playhead then runs over the whole show */
  show: boolean;
  /** the zoom moment being edited, shared by the timeline and the motion panel */
  cue: string | null;
  /** true once something has been dropped in, so the empty start screen steps aside */
  started: boolean;

  setTool(t: MockupTool): void;
  select(id: string | null): void;
  setTime(t: number): void;
  setPlaying(p: boolean): void;
  setShow(on: boolean): void;
  setCue(id: string | null): void;
  start(): void;

  /** consecutive changes with the same key, such as one slider drag, are one undo step */
  setSlide(patch: Partial<Slide> | ((s: Slide) => Partial<Slide>), key?: string): void;
  setItem(id: string, patch: Partial<Item> | ((i: Item) => Partial<Item>), key?: string): void;
  setText(id: string, patch: Partial<TextItem> | ((t: TextItem) => Partial<TextItem>), key?: string): void;
  setShape(id: string, patch: Partial<Shape> | ((sh: Shape) => Partial<Shape>), key?: string): void;
  addItem(device: string, media?: string | null): void;
  addText(t?: Partial<TextItem>): void;
  removeSelected(): void;
  duplicateSelected(): void;
  /** moves the selected item one step towards the front (+1) or back (-1) */
  restack(dir: 1 | -1): void;
  placeMedia(media: string): void;
  layout(l: Layout): void;
  setRatio(id: string, w?: number, h?: number): void;

  addSlide(copy: boolean): void;
  removeSlide(id: string): void;
  setActive(id: string): void;
  moveSlide(id: string, dir: 1 | -1): void;

  undo(): void;
  redo(): void;
  reset(): void;
  /** starts a fresh project set up for one device or use; ignored once there is work */
  applyPreset(p: MockupPreset | null): void;
  /** gives every slide the selected text's look and place, matched by order, so a set reads as one */
  textStyleToAll(): void;
  /** gives every slide this slide's backdrop */
  backdropToAll(): void;
  /** replaces the project with slides a template built, and puts the first headline up for editing */
  applyTemplate(slides: Slide[]): void;
}

const HISTORY = 100;

export const activeSlide = (s: Pick<State, "slides" | "active">) => s.slides.find((x) => x.id === s.active) ?? s.slides[0]!;

export const useMockup = create<State>()((set, get) => {
  let lastKey: string | null = null;
  let lastAt = 0;

  const commit = (slides: Slide[], key?: string, active = get().active) => {
    const t = performance.now();
    const merge = key && key === lastKey && t - lastAt < 1200;
    lastKey = key ?? null;
    lastAt = t;
    set((s) => (merge ? { slides, active, future: [] } : { slides, active, past: [...s.past.slice(-HISTORY), { slides: s.slides, active: s.active }], future: [] }));
  };

  const editActive = (f: (s: Slide) => Slide, key?: string) => {
    const st = get();
    const cur = activeSlide(st);
    commit(
      st.slides.map((x) => (x.id === cur.id ? f(x) : x)),
      key,
    );
  };

  const first = newSlide();

  return {
    slides: [first],
    active: first.id,
    tool: "device",
    selected: first.items[0]!.id,
    past: [],
    future: [],
    time: 0,
    playing: false,
    show: false,
    cue: null,
    started: false,

    setTool: (tool) => set({ tool }),
    select: (selected) => set({ selected }),
    setTime: (time) => set({ time }),
    setPlaying: (playing) => set({ playing }),
    setShow: (show) => set({ show, time: 0 }),
    setCue: (cue) => set({ cue }),
    start: () => set({ started: true }),

    setSlide(patch, key) {
      editActive((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch) }), key);
    },
    setItem(id, patch, key) {
      editActive((s) => ({ ...s, items: s.items.map((i) => (i.id === id ? { ...i, ...(typeof patch === "function" ? patch(i) : patch) } : i)) }), key);
    },
    setText(id, patch, key) {
      editActive((s) => ({ ...s, texts: s.texts.map((t) => (t.id === id ? { ...t, ...(typeof patch === "function" ? patch(t) : patch) } : t)) }), key);
    },
    setShape(id, patch, key) {
      editActive((s) => ({ ...s, fx: { ...s.fx, shapes: s.fx.shapes.map((sh) => (sh.id === id ? { ...sh, ...(typeof patch === "function" ? patch(sh) : patch) } : sh)) } }), key);
    },
    addItem(device, media = null) {
      const cur = activeSlide(get());
      const sel = cur.items.find((i) => i.id === get().selected);
      const it = newItem(device, media ?? sel?.media ?? null, cur.items.length ? { x: 0.5 + 0.08 * (cur.items.length % 3), y: 0.5 } : {});
      editActive((s) => ({ ...s, items: [...s.items, it] }));
      set({ selected: it.id, started: true });
    },
    addText(t) {
      const cur = activeSlide(get());
      const dark = cur.bg.kind === "solid" && /^#(f|e|d)/i.test(cur.bg.color);
      const text = newText(undefined, { color: dark ? "#111114" : "#ffffff", ...t });
      editActive((s) => ({ ...s, texts: [...s.texts, text] }));
      set({ selected: text.id, tool: "text" });
    },
    removeSelected() {
      const id = get().selected;
      if (!id) return;
      editActive((s) => ({ ...s, items: s.items.filter((i) => i.id !== id), texts: s.texts.filter((t) => t.id !== id), fx: { ...s.fx, shapes: s.fx.shapes.filter((sh) => sh.id !== id) }, anim: { ...s.anim, enter: Object.fromEntries(Object.entries(s.anim.enter).filter(([k]) => k !== id)), act: Object.fromEntries(Object.entries(s.anim.act).filter(([k]) => k !== id)) } }));
      set({ selected: null });
    },
    duplicateSelected() {
      const id = get().selected;
      const cur = activeSlide(get());
      const it = cur.items.find((i) => i.id === id);
      const tx = cur.texts.find((t) => t.id === id);
      const sh = cur.fx.shapes.find((x) => x.id === id);
      if (sh) {
        const copy = { ...structuredClone(sh), id: uid("s"), x: sh.x + 0.05, y: sh.y + 0.05 };
        editActive((s) => ({ ...s, fx: { ...s.fx, shapes: [...s.fx.shapes, copy] } }));
        set({ selected: copy.id });
      } else if (it) {
        const copy = { ...structuredClone(it), id: uid("i"), x: it.x + 0.04, y: it.y + 0.04 };
        editActive((s) => ({ ...s, items: [...s.items, copy] }));
        set({ selected: copy.id });
      } else if (tx) {
        const copy = { ...structuredClone(tx), id: uid("t"), y: tx.y + 0.06 };
        editActive((s) => ({ ...s, texts: [...s.texts, copy] }));
        set({ selected: copy.id });
      }
    },
    restack(dir) {
      const id = get().selected;
      editActive((s) => {
        const i = s.items.findIndex((x) => x.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= s.items.length) return s;
        const items = [...s.items];
        [items[i], items[j]] = [items[j]!, items[i]!];
        return { ...s, items };
      });
    },
    placeMedia(media) {
      const st = get();
      const cur = activeSlide(st);
      // the selected device takes it first, then the first empty screen, then a new device
      const target = cur.items.find((i) => i.id === st.selected && !i.media) ?? cur.items.find((i) => !i.media) ?? (st.started ? null : cur.items[0]);
      if (target) {
        get().setItem(target.id, { media });
        set({ selected: target.id, started: true });
      } else get().addItem(cur.items.find((i) => i.id === st.selected)?.device ?? "screenshot", media);
    },
    layout(l) {
      editActive((s) => ({ ...s, items: applyLayout(s.items, l) }));
    },
    setRatio(id, w, h) {
      const r = ratioOf(id);
      editActive((s) => ({ ...s, ratio: id, w: Math.round(w ?? r?.w ?? s.w), h: Math.round(h ?? r?.h ?? s.h) }), "ratio");
    },

    addSlide(copy) {
      const st = get();
      const cur = activeSlide(st);
      // a copy keeps its motion, so the entrances and actions follow the new ids
      const ids = new Map<string, string>([...cur.items.map((i) => [i.id, uid("i")] as const), ...cur.texts.map((t) => [t.id, uid("t")] as const)]);
      const rekey = <V,>(r: Record<string, V>) => Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (ids.has(k) ? [[ids.get(k)!, v]] : [])));
      const next: Slide = copy
        ? { ...structuredClone(cur), id: uid("sl"), items: cur.items.map((i) => ({ ...i, id: ids.get(i.id)! })), texts: cur.texts.map((t) => ({ ...t, id: ids.get(t.id)! })), anim: { ...structuredClone(cur.anim), enter: rekey(cur.anim.enter), act: rekey(cur.anim.act) } }
        : { ...newSlide([]), ratio: cur.ratio, w: cur.w, h: cur.h, bg: structuredClone(cur.bg) };
      const at = st.slides.findIndex((x) => x.id === cur.id) + 1;
      commit([...st.slides.slice(0, at), next, ...st.slides.slice(at)], undefined, next.id);
      set({ selected: next.items[0]?.id ?? null });
    },
    removeSlide(id) {
      const st = get();
      if (st.slides.length < 2) return;
      const at = st.slides.findIndex((x) => x.id === id);
      const slides = st.slides.filter((x) => x.id !== id);
      commit(slides, undefined, st.active === id ? slides[Math.max(0, at - 1)]!.id : st.active);
    },
    setActive(id) {
      set({ active: id, selected: get().slides.find((x) => x.id === id)?.items[0]?.id ?? null, time: 0, show: false });
    },
    moveSlide(id, dir) {
      const st = get();
      const i = st.slides.findIndex((x) => x.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= st.slides.length) return;
      const slides = [...st.slides];
      [slides[i], slides[j]] = [slides[j]!, slides[i]!];
      commit(slides);
    },

    undo() {
      const { past, slides, active, future } = get();
      if (!past.length) return;
      lastKey = null;
      const prev = past[past.length - 1]!;
      set({ ...prev, past: past.slice(0, -1), future: [{ slides, active }, ...future] });
    },
    redo() {
      const { past, slides, active, future } = get();
      if (!future.length) return;
      lastKey = null;
      const next = future[0]!;
      set({ ...next, past: [...past, { slides, active }], future: future.slice(1) });
    },
    applyPreset(p) {
      if (get().started) return;
      const pose = p?.pose ?? {};
      const s = newSlide((p?.devices ?? ["iphone-17-pro-max"]).map((d) => newItem(d, null, pose)));
      const r = p?.ratio ? ratioOf(p.ratio) : undefined;
      if (r) Object.assign(s, { ratio: r.id, w: r.w, h: r.h });
      const l = LAYOUTS.find((x) => x.id === (p?.layout ?? (s.items.length > 1 ? "center" : "")));
      if (l) s.items = applyLayout(s.items, l);
      if (p?.headline) s.texts = [newText(p.headline)];
      if (p?.recipe) s.anim = { ...s.anim, ...recipe(s, p.recipe) };
      set({ slides: [s], active: s.id, selected: s.items[0]?.id ?? null, past: [], future: [], time: 0, playing: false, show: false, started: true });
    },
    textStyleToAll() {
      const st = get();
      const cur = activeSlide(st);
      const at = cur.texts.findIndex((t) => t.id === st.selected);
      if (at < 0) return;
      const { id: _id, text: _text, ...look } = cur.texts[at]!;
      commit(st.slides.map((x) => (x.id === cur.id || !x.texts[at] ? x : { ...x, texts: x.texts.map((t, i) => (i === at ? { ...t, ...structuredClone(look) } : t)) })));
    },
    backdropToAll() {
      const st = get();
      const cur = activeSlide(st);
      commit(st.slides.map((x) => (x.id === cur.id ? x : { ...x, bg: structuredClone(cur.bg) })));
    },
    applyTemplate(slides) {
      if (!slides.length) return;
      const first = slides[0]!;
      set({ slides, active: first.id, selected: first.texts[0]?.id ?? first.items[0]?.id ?? null, tool: first.texts.length ? "text" : "device", past: [], future: [], time: 0, playing: false, show: false, started: true });
    },
    reset() {
      const s = newSlide();
      set({ slides: [s], active: s.id, selected: s.items[0]!.id, past: [], future: [], time: 0, playing: false, show: false, started: false });
    },
  };
});

/** what a reload brings back: the slides and the pictures on them, not the undo history */
interface SavedMockup {
  slides: Slide[];
  active: string;
  media: { id: string; file: File | null }[];
}

/** Brings back the saved project; false when there is none to bring back. */
export async function restoreMockup(): Promise<boolean> {
  const saved = await loadProject<SavedMockup>("mockup");
  if (!saved?.state.slides.length || useMockup.getState().started) return false;
  const p = saved.state;
  // a picture that fails to open leaves its screen empty rather than losing the whole project
  await Promise.all(p.media.map((m) => (m.file ? addMedia(m.file, m.id).catch(() => null) : null)));
  const active = p.slides.some((x) => x.id === p.active) ? p.active : p.slides[0]!.id;
  useMockup.setState({ slides: p.slides, active, selected: p.slides.find((x) => x.id === active)?.items[0]?.id ?? null, past: [], future: [], time: 0, playing: false, show: false, started: true });
  return true;
}

let hadWork = false;

if (typeof window !== "undefined") {
  autosave(
    "mockup",
    useMockup.subscribe,
    // starting over removes the saved project; an empty device is not saved, nor allowed to replace one
    (asked): SavedMockup | null | undefined => {
      const s = useMockup.getState();
      if (!s.started) return null;
      // any edit counts, a backdrop or an angle on an empty device too; undo history is how an edit is told from a fresh start
      const work = s.past.length > 0 || s.future.length > 0 || s.slides.length > 1 || s.slides.some((x) => x.texts.length || x.items.some((i) => i.media) || (x.bg.kind === "image" && x.bg.image));
      if (work || asked) hadWork = true;
      // emptied by hand it is removed; empty from the start it leaves an earlier project alone
      else if (!asked) return hadWork ? null : undefined;
      return { slides: s.slides, active: s.active, media: allMedia().map((m) => ({ id: m.id, file: m.file })) };
    },
    (s, prev) => s.slides !== prev.slides || s.active !== prev.active || s.started !== prev.started,
  );
}
