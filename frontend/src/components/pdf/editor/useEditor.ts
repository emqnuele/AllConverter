import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { FontId } from "@/engine/workers/pdfedit";
import type { PdfImage } from "../panels/images";

interface Base {
  id: string;
  /** the page key it sits on */
  key: string;
  /** the page's extra rotation when it was placed; a later turn would misplace it */
  rotate: number;
  /** visible page size in points */
  pw: number;
  ph: number;
  /** shares of the visible page, from its top left corner */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ItemBody =
  | { kind: "text"; text: string; font: FontId; bold: boolean; size: number; color: string }
  | { kind: "image"; image: PdfImage; signature?: boolean }
  | { kind: "rect"; role: "box" | "highlight" | "whiteout"; fill: string | null; stroke: string | null; opacity: number }
  | { kind: "check"; color: string }
  | { kind: "redact" };

export type EditorItem = Base & ItemBody;
/** an item before it has an id; omit on a union would flatten it, so this distributes */
export type NewItem = EditorItem extends infer T ? (T extends EditorItem ? Omit<T, "id"> : never) : never;

/** What a drag on empty page space draws. */
export type DrawMode = "none" | "redact" | "box" | "highlight" | "whiteout";

export function useEditorState() {
  const [items, setItems] = useState<EditorItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [draw, setDraw] = useState<DrawMode>("none");

  const add = useCallback((item: NewItem, edit = false) => {
    const id = crypto.randomUUID();
    setItems((xs) => [...xs, { ...item, id } as EditorItem]);
    setActive(id);
    if (edit) setEditing(id);
    return id;
  }, []);

  const update = useCallback((id: string, patch: Partial<EditorItem>) => setItems((xs) => xs.map((x) => (x.id === id ? ({ ...x, ...patch } as EditorItem) : x))), []);

  const remove = useCallback((id: string) => {
    setItems((xs) => xs.filter((x) => x.id !== id));
    setActive((a) => (a === id ? null : a));
    setEditing((e) => (e === id ? null : e));
  }, []);

  const clear = useCallback(() => {
    setItems([]);
    setActive(null);
    setEditing(null);
  }, []);

  return useMemo(
    () => ({ items, setItems, active, setActive, editing, setEditing, page, setPage, draw, setDraw, add, update, remove, clear }),
    [items, active, editing, page, draw, add, update, remove, clear],
  );
}

export type EditorState = ReturnType<typeof useEditorState>;

export const EditorContext = createContext<EditorState | null>(null);

export function useEditor(): EditorState {
  const e = useContext(EditorContext);
  if (!e) throw new Error("useEditor outside the pdf studio");
  return e;
}
