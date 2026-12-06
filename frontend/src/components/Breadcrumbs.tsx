import { ChevronRight } from "lucide-react";
import { Link } from "@/lib/router";
import type { Crumb } from "@/seo/catalog";

export default function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  // a section page under the home page is already named by its h1, so only deeper pages get a trail
  if (trail.length < 3) return null;
  const last = trail.length - 1;
  return (
    <nav aria-label="Breadcrumb" className="mb-5">
      <ol className="inline-flex max-w-full items-center gap-1 text-[0.8rem] text-mute">
        {trail.map((c, i) => (
          <li key={c.path} className={`flex items-center gap-1 ${i === last ? "min-w-0" : "shrink-0"}`}>
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />}
            {i === last ? (
              <span aria-current="page" className="truncate text-ink-2">
                {c.name}
              </span>
            ) : (
              <Link href={c.path} className="rounded-sm underline-offset-[3px] hover:text-ink hover:underline">
                {c.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
