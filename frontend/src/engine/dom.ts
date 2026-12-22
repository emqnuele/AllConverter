import { widest } from "./text";
import type { ProgressFn } from "./types";

/** Conversions that need DOMParser, which workers lack; inputs are small text files. */
export async function htmlToText(file: Blob, target: "md" | "txt", progress: ProgressFn): Promise<Blob> {
  const DOMPurify = (await import("dompurify")).default;
  const clean = DOMPurify.sanitize(await file.text(), { WHOLE_DOCUMENT: true, RETURN_DOM: true }) as HTMLElement;
  progress(0.5, "converting");
  if (target === "txt") {
    clean.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,tr,pre,blockquote,div,br").forEach((el) => el.append("\n"));
    return new Blob([(clean.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim() + "\n"]);
  }
  const { default: TurndownService } = await import("turndown");
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
  td.remove(["script", "style", "head"] as (keyof HTMLElementTagNameMap)[]);
  td.addRule("table", {
    filter: "table",
    replacement: (_content, node) => {
      const rows = [...(node as HTMLTableElement).rows].map((r) => [...r.cells].map((c) => (c.textContent ?? "").trim().replace(/\|/g, "\\|")));
      if (!rows.length) return "";
      const width = widest(rows);
      const line = (r: string[]) => "| " + Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ") + " |";
      return "\n\n" + [line(rows[0]!), "|" + " --- |".repeat(width), ...rows.slice(1).map(line)].join("\n") + "\n\n";
    },
  });
  return new Blob([td.turndown(clean.querySelector("body") ?? clean) + "\n"]);
}

function elementToJson(el: Element): unknown {
  const children = [...el.children];
  if (!children.length && !el.attributes.length) return el.textContent?.trim() ?? "";
  const node: Record<string, unknown> = {};
  for (const a of el.attributes) node[`@${a.name}`] = a.value;
  for (const child of children) {
    const v = elementToJson(child);
    const prev = node[child.tagName];
    if (prev === undefined) node[child.tagName] = v;
    // copying the list for every sibling made large files take time with the square of their rows
    else if (Array.isArray(prev)) prev.push(v);
    else node[child.tagName] = [prev, v];
  }
  return node;
}

export async function xmlToJson(file: Blob): Promise<{ tree: Blob; records: Blob }> {
  const doc = new DOMParser().parseFromString(await file.text(), "application/xml");
  const err = doc.querySelector("parsererror");
  if (err) throw new Error("Invalid XML: " + (err.textContent ?? "").slice(0, 120));
  const root = doc.documentElement;
  const tree = { [root.tagName]: elementToJson(root) };
  // the repeated children of the root are the natural rows of a table view
  const records = [...root.children].map((child) => {
    const rec: Record<string, string> = {};
    for (const a of child.attributes) rec[a.name] = a.value;
    for (const g of child.children) rec[g.tagName] = g.textContent?.trim() ?? "";
    if (!child.children.length && !child.attributes.length) rec[child.tagName] = child.textContent?.trim() ?? "";
    return rec;
  });
  return { tree: new Blob([JSON.stringify(tree, null, 2)]), records: new Blob([JSON.stringify(records)]) };
}
