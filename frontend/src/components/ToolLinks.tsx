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
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g.title}>
            <h3 className="text-[0.95rem] font-semibold text-ink-2">{g.title}</h3>
            <ul className="mt-2 space-y-1.5">
              {g.links.map((l) => (
                <li key={l.href}>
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
