import { Link } from "@/lib/router";
import { COMPRESS_GROUPS, compressPath, compressTitle, type CompressPage } from "@/seo/compress";

const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";

/** Every compression page, grouped the way people look for them. */
export function CompressDirectory({ title = "What you can compress" }: { title?: string }) {
  return (
    <section className="mt-16" aria-labelledby="compress-dir-title">
      <h2 id="compress-dir-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-3">
        {COMPRESS_GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.pages.map((p) => (
                <li key={p.slug}>
                  <Link href={compressPath(p)} className={linkClass}>
                    {compressTitle(p)}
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

export function HowItWorks({ text }: { text: string }) {
  return (
    <section className="mt-16" aria-labelledby="how-title">
      <h2 id="how-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        How it works
      </h2>
      <p className="mt-3 max-w-[62ch] text-[0.95rem] leading-relaxed text-mute">{text}</p>
    </section>
  );
}

export function RelatedCompress({ pages }: { pages: CompressPage[] }) {
  return (
    <section className="mt-16" aria-labelledby="related-compress-title">
      <h2 id="related-compress-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        Compress something else
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {pages.map((p) => (
          <li key={p.slug}>
            <Link href={compressPath(p)} className={linkClass}>
              {compressTitle(p)}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[0.86rem]">
        <Link href="/compress" className="font-medium text-accent underline-offset-[3px] hover:underline">
          See everything you can compress
        </Link>
      </p>
    </section>
  );
}
