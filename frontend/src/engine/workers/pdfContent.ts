// a content stream lexer just deep enough to drop the operators that paint text and keep everything else byte for byte

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([...`()<>[]{}/%`].map((c) => c.charCodeAt(0)));
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const SHOW = new Set(["Tj", "TJ", "'", '"']);

export interface StripResult {
  bytes: Uint8Array;
  /** text operators that painted visible glyphs */
  shown: number;
  /** text operators in render mode 3, the invisible layer OCR puts over a scan */
  hidden: number;
  /** names given to Do, so form xobjects can be cleaned the same way */
  forms: Set<string>;
}

interface Token {
  start: number;
  end: number;
  text: string;
}

const latin1 = (b: Uint8Array, s: number, e: number) => {
  let out = "";
  for (let i = s; i < e; i++) out += String.fromCharCode(b[i]!);
  return out;
};

/** Removes every text showing operator whose render mode leaves the clip alone, keeping the text state they would have set. */
export function stripText(src: Uint8Array): StripResult {
  const n = src.length;
  const keep: [number, number][] = [];
  const extra = new Map<number, string>();
  let from = 0;
  let operands: Token[] = [];
  let tr = 0;
  const stack: number[] = [];
  let shown = 0;
  let hidden = 0;
  const forms = new Set<string>();
  let i = 0;

  const skipString = (j: number) => {
    let depth = 0;
    for (; j < n; j++) {
      const c = src[j]!;
      if (c === 0x5c) j++;
      else if (c === 0x28) depth++;
      else if (c === 0x29 && --depth === 0) return j + 1;
    }
    return n;
  };

  while (i < n) {
    const c = src[i]!;
    if (WS.has(c)) {
      i++;
      continue;
    }
    const start = i;
    if (c === 0x25) {
      while (i < n && src[i] !== 10 && src[i] !== 13) i++;
      continue;
    }
    if (c === 0x28) {
      i = skipString(i);
      operands.push({ start, end: i, text: "" });
      continue;
    }
    if (c === 0x3c) {
      if (src[i + 1] === 0x3c) i += 2;
      else {
        while (i < n && src[i] !== 0x3e) i++;
        i++;
      }
      operands.push({ start, end: i, text: "" });
      continue;
    }
    if (c === 0x3e && src[i + 1] === 0x3e) {
      i += 2;
      operands.push({ start, end: i, text: "" });
      continue;
    }
    if (c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d) {
      i++;
      operands.push({ start, end: i, text: "" });
      continue;
    }
    if (c === 0x2f) {
      i++;
      while (i < n && !WS.has(src[i]!) && !DELIM.has(src[i]!)) i++;
      operands.push({ start, end: i, text: latin1(src, start, i) });
      continue;
    }
    while (i < n && !WS.has(src[i]!) && !DELIM.has(src[i]!)) i++;
    if (i === start) {
      // a stray delimiter such as ) or } on its own; step over it rather than loop
      i++;
      continue;
    }
    const word = latin1(src, start, i);
    if (NUMBER.test(word) || word === "true" || word === "false" || word === "null") {
      operands.push({ start, end: i, text: word });
      continue;
    }

    const opStart = operands[0]?.start ?? start;
    if (word === "BI") {
      // inline image data is binary and may hold any byte, so jump past it to the EI that ends it
      const id = indexOfWord(src, "ID", i);
      let j = id < 0 ? n : id + 3;
      for (; j < n - 1; j++) {
        if (src[j] === 0x45 && src[j + 1] === 0x49 && WS.has(src[j - 1]!) && (j + 2 >= n || WS.has(src[j + 2]!) || DELIM.has(src[j + 2]!))) break;
      }
      i = Math.min(n, j + 2);
    } else if (word === "q") stack.push(tr);
    else if (word === "Q") tr = stack.pop() ?? 0;
    else if (word === "Tr") tr = Number(operands.at(-1)?.text ?? 0) || 0;
    else if (word === "Do" && operands.at(-1)?.text.startsWith("/")) forms.add(operands.at(-1)!.text.slice(1));
    else if (SHOW.has(word)) {
      // modes 4 to 7 add the glyphs to the clip, and taking them away would hide whatever the clip guards
      if (tr <= 3) {
        if (tr === 3) hidden++;
        else shown++;
        keep.push([from, opStart]);
        from = i;
        // ' and " also move to the next line, and " sets the spacing too, so that much stays
        if (word === "'") extra.set(keep.length - 1, " T*");
        else if (word === '"') {
          const [aw, ac] = operands.filter((t) => t.text);
          extra.set(keep.length - 1, ` ${aw?.text ?? 0} Tw ${ac?.text ?? 0} Tc T*`);
        }
      }
    }
    operands = [];
  }
  keep.push([from, n]);

  let size = 0;
  const tails = keep.map((_, k) => new TextEncoder().encode(extra.get(k) ?? ""));
  keep.forEach(([s, e], k) => (size += e - s + tails[k]!.length));
  const out = new Uint8Array(size);
  let at = 0;
  keep.forEach(([s, e], k) => {
    out.set(src.subarray(s, e), at);
    at += e - s;
    out.set(tails[k]!, at);
    at += tails[k]!.length;
  });
  return { bytes: out, shown, hidden, forms };
}

function indexOfWord(src: Uint8Array, word: string, from: number): number {
  const a = word.charCodeAt(0);
  const b = word.charCodeAt(1);
  for (let j = from; j < src.length - 1; j++) {
    if (src[j] === a && src[j + 1] === b && WS.has(src[j - 1]!) && (j + 2 >= src.length || WS.has(src[j + 2]!))) return j;
  }
  return -1;
}
