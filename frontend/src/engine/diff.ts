// myers' diff, the algorithm behind git diff, on lines first and then on the words of the lines that changed

export type Op = "same" | "add" | "del";
export interface Piece {
  op: Op;
  text: string;
}

/** Edit script between two token lists; gives up and reports a full replacement past maxD edits. */
export function diffTokens(a: string[], b: string[], maxD = 4000): { op: Op; a: number; b: number }[] {
  // the common start and end are trimmed first, which is most of a document between two versions
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) endA--, endB--;
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const N = A.length;
  const M = B.length;
  const max = Math.min(N + M, maxD);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  outer: for (let d = 0; d <= max; d++) {
    // only the diagonals reachable so far are kept, so memory grows with d squared, not d times the length
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) x++, y++;
      v[off + k] = x;
      if (x >= N && y >= M) {
        found = d;
        break outer;
      }
    }
  }
  const ops: { op: Op; a: number; b: number }[] = [];
  const head = Array.from({ length: start }, (_, i) => ({ op: "same" as Op, a: i, b: i }));
  const tail = Array.from({ length: a.length - endA }, (_, i) => ({ op: "same" as Op, a: endA + i, b: endB + i }));
  if (found < 0) {
    // too different to align: everything old goes, everything new comes
    return [...head, ...A.map((_, i) => ({ op: "del" as Op, a: start + i, b: -1 })), ...B.map((_, i) => ({ op: "add" as Op, a: -1, b: start + i })), ...tail];
  }
  let x = N;
  let y = M;
  for (let d = found; d > 0; d--) {
    const vv = trace[d]!;
    const at = (kk: number) => vv[kk + d + 1]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) ops.push({ op: "same", a: start + --x, b: start + --y });
    if (x === prevX) ops.push({ op: "add", a: -1, b: start + --y });
    else ops.push({ op: "del", a: start + --x, b: -1 });
  }
  while (x > 0 && y > 0) ops.push({ op: "same", a: start + --x, b: start + --y });
  return [...head, ...ops.reverse(), ...tail];
}

const words = (s: string) => s.match(/\s+|[\p{L}\p{N}_'’-]+|[^\s\p{L}\p{N}]/gu) ?? [];

export interface DiffResult {
  pieces: Piece[];
  added: number;
  removed: number;
}

/** Paragraph lists in, a single stream of kept, added and removed text out. */
export function diffParagraphs(a: string[], b: string[]): DiffResult {
  const lines = diffTokens(a, b, 3000);
  const pieces: Piece[] = [];
  let added = 0;
  let removed = 0;
  const push = (op: Op, text: string) => {
    const last = pieces[pieces.length - 1];
    if (last && last.op === op) last.text += text;
    else pieces.push({ op, text });
  };
  for (let i = 0; i < lines.length; ) {
    if (lines[i]!.op === "same") {
      push("same", a[lines[i]!.a]! + "\n");
      i++;
      continue;
    }
    // a run of changed paragraphs is compared word by word, so a one word edit shows as one word
    const dels: string[] = [];
    const adds: string[] = [];
    while (i < lines.length && lines[i]!.op !== "same") {
      if (lines[i]!.op === "del") dels.push(a[lines[i]!.a]!);
      else adds.push(b[lines[i]!.b]!);
      i++;
    }
    const wa = words(dels.join("\n"));
    const wb = words(adds.join("\n"));
    for (const o of diffTokens(wa, wb, 2500)) {
      const t = o.op === "add" ? wb[o.b]! : wa[o.a]!;
      if (o.op === "add" && t.trim()) added++;
      if (o.op === "del" && t.trim()) removed++;
      push(o.op, t);
    }
    push("same", "\n");
  }
  return { pieces, added, removed };
}
