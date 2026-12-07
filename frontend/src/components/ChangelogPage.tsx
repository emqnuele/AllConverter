import { CHANGELOG } from "@/seo/changelog";

const DAY = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-[46rem]">
      <ol className="relative space-y-10 border-l border-line pl-6">
        {CHANGELOG.map((r) => (
          <li key={r.date} className="relative">
            <span aria-hidden className="absolute top-[0.55rem] -left-[1.86rem] h-2.5 w-2.5 rounded-full bg-accent ring-4 ring-canvas" />
            <time dateTime={r.date} className="text-[0.8rem] font-medium tracking-wide text-faint uppercase">
              {DAY.format(new Date(`${r.date}T00:00:00Z`))}
            </time>
            <h2 className="mt-1 text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">{r.title}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[0.93rem] leading-relaxed text-mute marker:text-faint">
              {r.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="mt-10 text-[0.84rem] text-faint">
        Follow along with the{" "}
        <a href="/changelog.xml" className="text-accent underline-offset-[3px] hover:underline">
          feed
        </a>
        .
      </p>
    </div>
  );
}
