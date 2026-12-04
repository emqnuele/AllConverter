import { Link } from "@/lib/router";
import { PDF_GROUPS, pdfToolPath, type PdfTool } from "@/seo/pdf";

const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";

/** Every pdf tool with a page, grouped as in the studio. Plain links, so they are crawlable before the studio loads. */
export function PdfDirectory({ title = "Every PDF tool" }: { title?: string }) {
  return (
    <section className="mt-16" aria-labelledby="pdf-dir-title">
      <h2 id="pdf-dir-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-3">
        {PDF_GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.tools.map((t) => (
                <li key={t.id}>
                  <Link href={pdfToolPath(t)} className={linkClass}>
                    {t.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export function RelatedPdfTools({ tools }: { tools: PdfTool[] }) {
  return (
    <section className="mt-16" aria-labelledby="related-pdf-title">
      <h2 id="related-pdf-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        More PDF tools
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {tools.map((t) => (
          <li key={t.id}>
            <Link href={pdfToolPath(t)} className={linkClass}>
              {t.title}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[0.86rem]">
        <Link href="/pdf" className="font-medium text-accent underline-offset-[3px] hover:underline">
          See every PDF tool
        </Link>
      </p>
    </section>
  );
}
