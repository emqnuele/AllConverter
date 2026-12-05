import { Link } from "@/lib/router";
import { AI_GROUPS, aiPath, type AiPage } from "@/seo/ai";

const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";

/** Every AI tool page, grouped by the kind of file it takes. */
export function AiDirectory({ title = "AI tools" }: { title?: string }) {
  return (
    <section className="mt-16" aria-labelledby="ai-dir-title">
      <h2 id="ai-dir-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-3">
        {AI_GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.pages.map((p) => (
                <li key={p.slug}>
                  <Link href={aiPath(p)} className={linkClass}>
                    {p.title}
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

export function RelatedAi({ pages, title = "More AI tools" }: { pages: AiPage[]; title?: string }) {
  if (!pages.length) return null;
  return (
    <section className="mt-16" aria-labelledby="related-ai-title">
      <h2 id="related-ai-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {pages.map((p) => (
          <li key={p.slug}>
            <Link href={aiPath(p)} className={linkClass}>
              {p.title}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[0.86rem]">
        <Link href="/ai" className="font-medium text-accent underline-offset-[3px] hover:underline">
          See every AI tool
        </Link>
      </p>
    </section>
  );
}
