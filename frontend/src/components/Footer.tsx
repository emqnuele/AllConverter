import { Link } from "@/lib/router";
import { LEGAL } from "@/seo/legal";

const link = "text-ink-2 underline-offset-4 transition-colors hover:text-accent hover:underline";

const TOOLS = [
  { href: "/", label: "Convert" },
  { href: "/compress", label: "Compress" },
  { href: "/pdf", label: "PDF tools" },
  { href: "/image", label: "Image editor" },
  { href: "/video", label: "Video editor" },
  { href: "/mockup", label: "Mockup generator" },
  { href: "/ai", label: "AI tools" },
  { href: "/tools", label: "All tools" },
];

const ABOUT = [
  { href: "/changelog", label: "What's new" },
  { href: "/credits", label: "Credits" },
  { href: LEGAL.privacy.path, label: "Privacy policy" },
  { href: LEGAL.terms.path, label: "Terms of use" },
];

const SOURCE = "https://github.com/emqnuele/allconverter";

function Column({ title, links, cols = 1, children }: { title: string; links: { href: string; label: string }[]; cols?: 1 | 2; children?: React.ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-[0.75rem] font-medium text-faint">{title}</h2>
      <ul className={`mt-2.5 grid gap-x-8 gap-y-1.5 text-[0.88rem] ${cols === 2 ? "grid-cols-2" : ""}`}>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={link}>
              {l.label}
            </Link>
          </li>
        ))}
        {children}
      </ul>
    </nav>
  );
}

const NAME = "allconverter";

export default function Footer() {
  return (
    <footer className="inverse @container mt-24 overflow-hidden rounded-t-[1.75rem] bg-canvas text-ink sm:rounded-t-[2.5rem]">
      <div className="mx-auto max-w-6xl px-6 pt-12 sm:px-10 sm:pt-14">
        <div className="flex flex-wrap justify-between gap-x-12 gap-y-9">
          <div className="max-w-md">
            <p className="text-[clamp(1.7rem,3.4vw,2.4rem)] leading-[1.02] font-extrabold tracking-[-0.045em]">
              Free. No account.
              <br />
              No tracking.
            </p>
            <p className="mt-4 max-w-sm text-[0.85rem] leading-relaxed text-mute">
              Files converted on your device never leave it. Files a tool has to send to the server are deleted as soon as you download the result, or after about two hours if you never do.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-14 gap-y-8">
            <Column title="Tools" links={TOOLS} cols={2} />
            <Column title="About" links={ABOUT}>
              <li>
                <a href={SOURCE} target="_blank" rel="noopener" className={link}>
                  Source code
                </a>
              </li>
              <li>
                <a href="https://emanuelefaraci.com" target="_blank" rel="noopener" className={link}>
                  Made by emqnuele
                </a>
              </li>
            </Column>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap justify-between gap-x-6 gap-y-1.5 text-[0.78rem] text-faint">
          <p>
            &copy; {new Date().getFullYear()}{" "}
            <a href="https://emanuelefaraci.com" target="_blank" rel="noopener" className="underline-offset-4 hover:text-ink hover:underline">
              Emanuele Faraci
            </a>
          </p>
          <p>
            Open source under the{" "}
            <a href={`${SOURCE}/blob/main/LICENSE`} target="_blank" rel="noopener" className="underline-offset-4 hover:text-ink hover:underline">
              MIT license
            </a>
          </p>
        </div>
      </div>

      {/* the name fills the width and runs off the bottom of the page; letters hop when the pointer crosses them */}
      <p aria-hidden className="mt-4 -mb-[0.2em] flex justify-center text-[20.5cqw] leading-[0.78] font-black tracking-[-0.075em] text-accent select-none">
        {[...NAME].map((c, i) => (
          <span key={i} className="inline-block transition-transform duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:-translate-y-[0.08em] motion-reduce:transition-none">
            {c}
          </span>
        ))}
      </p>
    </footer>
  );
}
