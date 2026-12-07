import { Link } from "@/lib/router";

const link = "text-mute underline-offset-2 hover:text-ink hover:underline";

export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-3xl px-4 pt-14 pb-10 text-[0.78rem] text-faint sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <p>Files converted on your device never leave it. Server conversions are deleted as soon as you download them.</p>
        <p className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/compress" className={link}>
            Compress
          </Link>
          <Link href="/pdf" className={link}>
            PDF tools
          </Link>
          <Link href="/image" className={link}>
            Image editor
          </Link>
          <Link href="/video" className={link}>
            Video editor
          </Link>
          <Link href="/ai" className={link}>
            AI tools
          </Link>
          <Link href="/tools" className={link}>
            All tools
          </Link>
          <Link href="/credits" className={link}>
            Credits
          </Link>
          <span>
            Made by{" "}
            <a href="https://emanuelefaraci.com" target="_blank" rel="noopener" className={link}>
              emqnuele
            </a>
          </span>
          <a href="https://github.com/emqnuele/allconverter" target="_blank" rel="noopener" className={link}>
            Source
          </a>
        </p>
      </div>
    </footer>
  );
}
