import type { ImageEdit } from "./imageEdit";

// the preview worker caches each stage by the identity of its inputs; a plain postMessage would hand it
// fresh copies every frame, so parts already sent travel as ids and keep their identity on the other side

/** lists whose items are applied one by one, so their items keep identity too */
const STEPPED = new Set(["retouch", "selects"]);

export interface PackedEdit {
  prims: Record<string, unknown>;
  refs: Record<string, number>;
  items: Record<string, number[]>;
  values: [number, unknown][];
}

/** Packs edits for one receiver; every pack must reach its unpacker, in order. */
export function editPacker() {
  const ids = new WeakMap<object, number>();
  let next = 1;
  let sent = new Set<number>();
  return (e: ImageEdit): PackedEdit => {
    const now = new Set<number>();
    const out: PackedEdit = { prims: {}, refs: {}, items: {}, values: [] };
    const ref = (v: object, send: boolean) => {
      let id = ids.get(v);
      if (!id) ids.set(v, (id = next++));
      if (!now.has(id)) {
        now.add(id);
        if (!sent.has(id)) out.values.push([id, send ? v : null]);
      }
      return id;
    };
    for (const [k, v] of Object.entries(e)) {
      if (v === null || typeof v !== "object") out.prims[k] = v;
      else if (STEPPED.has(k)) {
        out.items[k] = (v as object[]).map((it) => ref(it, true));
        out.refs[k] = ref(v, false);
      } else out.refs[k] = ref(v, true);
    }
    sent = now;
    return out;
  };
}

export function editUnpacker() {
  let known = new Map<number, unknown>();
  return (p: PackedEdit): ImageEdit => {
    const incoming = new Map(p.values);
    const kept = new Map<number, unknown>();
    const get = (id: number) => {
      const v = known.has(id) ? known.get(id) : incoming.get(id);
      kept.set(id, v);
      return v;
    };
    const e: Record<string, unknown> = { ...p.prims };
    for (const [k, id] of Object.entries(p.refs)) {
      const list = p.items[k];
      if (!list) {
        e[k] = get(id);
        continue;
      }
      const items = list.map(get);
      const same = known.get(id);
      const v = Array.isArray(same) ? same : items;
      kept.set(id, v);
      e[k] = v;
    }
    known = kept;
    return e as unknown as ImageEdit;
  };
}
