export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Matches how the server words its own limit, in whole megabytes or gigabytes. */
export function sizeLimit(n: number): string {
  const mb = Math.floor(n / 1024 ** 2);
  return mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb} MB`;
}

export function seconds(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export function ago(ts: number): string {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function sizeDelta(before: number, after: number): string | null {
  if (!before || !after) return null;
  const ratio = after / before;
  // past double a multiplier reads better than +900%; past ten the sizes alone tell the story
  if (ratio >= 10) return null;
  if (ratio >= 2) return `${ratio.toFixed(1)}×`;
  const pct = (ratio - 1) * 100;
  if (Math.abs(pct) < 1) return null;
  // rounding a 99.6% saving up to -100% would claim the file vanished
  if (pct <= -99) return `${Math.max(-99.9, pct).toFixed(1)}%`;
  return pct < 0 ? `${Math.round(pct)}%` : `+${Math.round(pct)}%`;
}

export function download(blob: Blob | string, name: string) {
  const a = document.createElement("a");
  const url = typeof blob === "string" ? blob : URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  if (typeof blob !== "string") setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
