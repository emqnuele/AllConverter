import { Link } from "@/lib/router";

const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";

export interface LinkItem {
  href: string;
  label: string;
}

/** Grouped plain links, crawlable before any studio loads. */
export function LinkDirectory({ id, title, groups }: { id: string; title: string; groups: { title: string; links: LinkItem[] }[] }) {
  return (
    <section className="mt-16" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {/* groups differ a lot in length, so the links flow across balanced columns instead of one group per column */}
      <div className="mt-5 gap-x-10 sm:columns-2 md:columns-3">
        {groups.map((g, i) => (
          <div key={g.title} className={i ? "mt-6" : undefined}>
            <h3 className="break-after-avoid pb-1 text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul>
              {g.links.map((l) => (
                <li key={l.href} className="break-inside-avoid py-[3px]">
                  <Link href={l.href} className={linkClass}>
                    {l.label}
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

export function RelatedLinks({ id, title, links, all }: { id: string; title: string; links: LinkItem[]; all?: LinkItem }) {
  if (!links.length) return null;
  return (
    <section className="mt-16" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={linkClass}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
      {all && (
        <p className="mt-6 text-[0.86rem]">
          <Link href={all.href} className="font-medium text-accent underline-offset-[3px] hover:underline">
            {all.label}
          </Link>
        </p>
      )}
    </section>
  );
}
