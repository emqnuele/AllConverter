import { Fragment } from "react";
import { Link } from "@/lib/router";
import { LEGAL, LEGAL_UPDATED, LEGAL_UPDATED_ISO, type Block, type LegalDoc } from "@/seo/legal";

const link = "font-medium text-accent underline-offset-[3px] hover:underline";

/** turns [words](href) into links; site paths stay inside the app, the rest open as plain links */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(p);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const [, label, href] = m;
        if (href!.startsWith("/"))
          return (
            <Link key={i} href={href!} className={link}>
              {label}
            </Link>
          );
        const external = href!.startsWith("http");
        return (
          <a key={i} href={href} className={link} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
            {label}
          </a>
        );
      })}
    </>
  );
}

function Body({ block }: { block: Block }) {
  if (typeof block === "string")
    return (
      <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-2">
        <Rich text={block} />
      </p>
    );
  return (
    <ul className="mt-3 space-y-2 border-l-2 border-line pl-4">
      {block.list.map((item) => (
        <li key={item} className="text-[0.95rem] leading-relaxed text-ink-2">
          <Rich text={item} />
        </li>
      ))}
    </ul>
  );
}

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const other = doc.id === "privacy" ? LEGAL.terms : LEGAL.privacy;
  return (
    <article className="mx-auto max-w-[46rem]">
      <p className="text-center text-[0.8rem] text-faint">
        Last updated <time dateTime={LEGAL_UPDATED_ISO}>{LEGAL_UPDATED}</time>
      </p>

      <section aria-labelledby="legal-summary" className="surface mt-6 rounded-[1.4rem] p-6 sm:p-7">
        <h2 id="legal-summary" className="text-[1.05rem] font-semibold tracking-[-0.01em] text-ink">
          In short
        </h2>
        <ul className="mt-3 space-y-2.5">
          {doc.summary.map((s) => (
            <li key={s} className="flex gap-3 text-[0.95rem] leading-relaxed text-ink-2">
              <span aria-hidden className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </section>

      <nav aria-label="Contents" className="mt-10">
        <ol className="grid gap-x-8 gap-y-1.5 text-[0.88rem] sm:grid-cols-2">
          {doc.sections.map((s, i) => (
            <li key={s.id} className="flex gap-2.5">
              <span className="tabular w-5 shrink-0 text-right text-faint">{i + 1}</span>
              <a href={`#${s.id}`} className="text-mute underline-offset-[3px] hover:text-ink hover:underline">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {doc.sections.map((s, i) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-title`} className="mt-12 scroll-mt-24 border-t border-line pt-8">
          <h2 id={`${s.id}-title`} className="flex items-baseline gap-3 text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
            <span className="tabular text-[0.95rem] font-medium text-faint">{i + 1}</span>
            {s.title}
          </h2>
          {s.body.map((b, j) => (
            <Body key={j} block={b} />
          ))}
        </section>
      ))}

      <p className="mt-14 border-t border-line pt-6 text-[0.88rem] text-mute">
        See also the{" "}
        <Link href={other.path} className={link}>
          {other.h1.toLowerCase()}
        </Link>{" "}
        and the{" "}
        <Link href="/credits" className={link}>
          credits
        </Link>
        .
      </p>
    </article>
  );
}
