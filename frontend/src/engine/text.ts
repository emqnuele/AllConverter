export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function escapeXml(s: string): string {
  return escapeHtml(s).replace(/'/g, "&apos;");
}

export function xmlTag(name: string, i: number): string {
  const tag = name.replace(/[^\w.-]/g, "_") || `column_${i + 1}`;
  return /^[A-Za-z_]/.test(tag) ? tag : `_${tag}`;
}

/** The most cells any row has; spreading a long table into Math.max overflows the call stack. */
export const widest = (rows: ArrayLike<unknown>[]): number => rows.reduce((n, r) => Math.max(n, r.length), 0);

const PAGE_CSS = `
:root{color-scheme:light dark}
body{max-width:46rem;margin:3rem auto;padding:0 1.25rem;font:16px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,h3{line-height:1.25;margin:2rem 0 .75rem}img{max-width:100%;height:auto}
pre,code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em}
pre{padding:1rem;overflow:auto;border-radius:8px;background:rgba(127,127,127,.12)}
table{border-collapse:collapse;width:100%;margin:1rem 0;font-size:.92em}
th,td{border:1px solid rgba(127,127,127,.35);padding:.4rem .6rem;text-align:left;vertical-align:top}
th{background:rgba(127,127,127,.1)}blockquote{margin:0;padding-left:1rem;border-left:3px solid rgba(127,127,127,.4);opacity:.85}
`;

export function htmlPage(body: string, title: string): string {
  return `<!doctype html>\n<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${PAGE_CSS}</style></head><body>\n${body}\n</body></html>\n`;
}
