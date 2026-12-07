import { Link } from "@/lib/router";
import { AI_CREDITS, CC_BY, LIBRARY_CREDITS, MODEL_CREDITS, type LibraryCredit } from "@/seo/credits";

const link = "text-accent underline-offset-[3px] hover:underline";
const heading = "text-[1.35rem] font-semibold tracking-[-0.02em] text-ink";
const row = "flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1";

function LibraryList({ items }: { items: LibraryCredit[] }) {
  return (
    <ul className="mt-4 divide-y divide-line border-y border-line">
      {items.map((l) => (
        <li key={l.name} className="py-3">
          <div className={row}>
            <a href={l.url} target="_blank" rel="noreferrer" className="text-[0.92rem] font-medium text-ink underline-offset-2 hover:underline">
              {l.name}
            </a>
            <span className="text-[0.78rem] text-faint">{l.license}</span>
          </div>
          <p className="mt-0.5 text-[0.84rem] leading-snug text-mute">{l.use}</p>
        </li>
      ))}
    </ul>
  );
}

export default function CreditsPage() {
  return (
    <div className="mx-auto max-w-[46rem]">
      <section aria-labelledby="credits-models-title">
        <h2 id="credits-models-title" className={heading}>
          3D device models
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-mute">
          The devices in the{" "}
          <Link href="/mockup" className={link}>
            mockup studio
          </Link>{" "}
          are the work of independent artists, published on Sketchfab and licensed under{" "}
          <a href={CC_BY.url} target="_blank" rel="noreferrer" className={link}>
            {CC_BY.name}
          </a>
          . Every model below was downloaded from the page linked with it, then modified for the web: this is the exact
          source, the author and what changed. The optimized copies served here stay under the same licence.
        </p>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-mute">
          AllConverter is not affiliated with, endorsed by or sponsored by Apple Inc. Apple, iPhone, iPad, MacBook,
          Apple Watch and Pro Display XDR are trademarks of Apple Inc. The models are the artists' own work, not Apple
          product imagery.
        </p>
        <div className="mt-6 divide-y divide-line border-y border-line">
          {MODEL_CREDITS.map((m) => (
            <div key={m.id} className="py-4">
              <h3 className="text-[0.95rem] font-semibold text-ink">{m.device}</h3>
              <p className="mt-1 text-[0.88rem] leading-relaxed text-mute">
                <a href={m.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
                  {m.title}
                </a>{" "}
                by{" "}
                <a href={m.authorUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
                  {m.author}
                </a>
                {", "}
                <a href={CC_BY.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">
                  {CC_BY.name}
                </a>
                {"."}
              </p>
              <p className="mt-1 text-[0.82rem] leading-relaxed text-faint">Modified: {m.changes}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-16" aria-labelledby="credits-ai-title">
        <h2 id="credits-ai-title" className={heading}>
          AI models
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-mute">
          Background and noise removal run in your browser with these open source models. The links go to the projects
          they come from.
        </p>
        <LibraryList items={AI_CREDITS} />
      </section>

      <section className="mt-16" aria-labelledby="credits-libraries-title">
        <h2 id="credits-libraries-title" className={heading}>
          Libraries and fonts
        </h2>
        <p className="mt-3 text-[0.95rem] leading-relaxed text-mute">
          AllConverter would not exist without open source software. These are the main libraries it runs on, with the
          licence each one is published under.
        </p>
        <LibraryList items={LIBRARY_CREDITS} />
      </section>
    </div>
  );
}
