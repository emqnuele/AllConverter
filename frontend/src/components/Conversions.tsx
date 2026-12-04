import { Link } from "@/lib/router";
import { POPULAR_GROUPS, name, pairPath, type Pair } from "@/seo/catalog";

const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";
const pairLabel = (p: Pair) => `${name(p.from)} to ${name(p.to)}`;

/** Plain links to every conversion page: how people browse, and how crawlers find them. */
export function PopularConversions() {
  return (
    <section className="mt-16" aria-labelledby="popular-title">
      <h2 id="popular-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        Popular conversions
      </h2>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
        {POPULAR_GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {g.pairs.map((p) => (
                <li key={pairPath(p)}>
                  <Link href={pairPath(p)} className={linkClass}>
                    {pairLabel(p)}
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

export function RelatedConversions({ pairs }: { pairs: Pair[] }) {
  return (
    <section className="mt-16" aria-labelledby="related-title">
      <h2 id="related-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        Related conversions
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {pairs.map((p) => (
          <li key={pairPath(p)}>
            <Link href={pairPath(p)} className={linkClass}>
              {pairLabel(p)}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[0.86rem]">
        <Link href="/" className="font-medium text-accent underline-offset-[3px] hover:underline">
          See every format
        </Link>
      </p>
    </section>
  );
}
