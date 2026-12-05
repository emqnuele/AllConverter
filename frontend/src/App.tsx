import { LazyMotion, MotionConfig } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { clearOpfs } from "@/engine/opfs";
import { fetchCapabilities } from "@/engine/server";
import { useLegacyHashRedirect, useHydrated, usePath } from "@/lib/router";
import { useDropTarget } from "@/lib/useDropTarget";
import { useLaunchedFiles } from "@/lib/useLaunchedFiles";
import { metaFor, parseRoute, relatedPairs } from "@/seo/catalog";
import { relatedCompress } from "@/seo/compress";
import { categoryOf } from "@/engine/formats";
import { aiFor, relatedAi } from "@/seo/ai";
import { relatedPdfTools } from "@/seo/pdf";
import { applyHead } from "@/seo/head";
import { useAi } from "@/state/ai";
import { useCompress } from "@/state/compress";
import { useStore } from "@/state/store";
import { PopularConversions, RelatedConversions } from "./components/Conversions";
import { CompressDirectory, HowItWorks, RelatedCompress } from "./components/compress/CompressLinks";
import Compressor from "./components/compress/Compressor";
import { AiDirectory, RelatedAi } from "./components/ai/AiLinks";
import AiStudio from "./components/ai/AiStudio";
import PdfDropZone from "./components/pdf/PdfDropZone";
import { PdfDirectory, RelatedPdfTools } from "./components/pdf/PdfLinks";
import Converter from "./components/Converter";
import Faq from "./components/Faq";
import Footer from "./components/Footer";
import Formats from "./components/Formats";
import Header from "./components/Header";
import History from "./components/History";

/** The kind of file a compression page is about, for suggesting the AI tool that fits it. */
function compressCategory(p: { group: string; slug: string }): string {
  if (p.group === "Images") return "image";
  if (p.group !== "Video and audio") return "document";
  return /video|mp4|mov/.test(p.slug) ? "video" : "audio";
}

const PdfStudio = lazy(() => import("./components/pdf/PdfStudio"));
const motionFeatures = () => import("@/lib/motionFeatures").then((mod) => mod.default);

/** The browser chrome follows the page's theme, not only the system's, once the visitor picks one. */
function syncThemeColor() {
  const color = document.documentElement.classList.contains("dark") ? "#07080c" : "#f7f8fa";
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => (meta.content = color));
}

function toggleTheme() {
  const dark = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", dark);
  localStorage.setItem("ac-theme", dark ? "dark" : "light");
  syncThemeColor();
}

export default function App({ path: serverPath = "/" }: { path?: string }) {
  const path = usePath(serverPath);
  const route = useMemo(() => parseRoute(path), [path]);
  const meta = metaFor(route);
  const mode = route.kind === "pdf" ? "pdf" : route.kind === "compress" ? "compress" : route.kind === "ai" ? "ai" : "convert";
  const hydrated = useHydrated();

  const [pdfInbox, setPdfInbox] = useState<File[]>([]);
  const addFiles = useStore((s) => s.addFiles);
  const setCaps = useStore((s) => s.setCaps);
  const setPreferred = useStore((s) => s.setPreferred);
  const hasConvertItems = useStore((s) => s.items.length > 0);
  const clear = useStore((s) => s.clear);
  const addToCompress = useCompress((s) => s.addFiles);
  const hasJobs = useCompress((s) => s.jobs.length > 0);
  const applyPreset = useCompress((s) => s.applyPreset);
  const addToAi = useAi((s) => s.addFiles);
  const hasAiJobs = useAi((s) => s.jobs.length > 0);
  const applyAiPreset = useAi((s) => s.applyPreset);
  const hasItems = mode === "compress" ? hasJobs : mode === "ai" ? hasAiJobs : hasConvertItems;

  useLegacyHashRedirect();
  useLaunchedFiles(addFiles);

  useEffect(() => {
    void fetchCapabilities().then(setCaps);
    void clearOpfs();
    if (localStorage.getItem("ac-theme")) syncThemeColor();
  }, [setCaps]);

  useEffect(() => {
    applyHead(route);
    setPreferred(route.kind === "pair" ? { from: route.pair.from, to: route.pair.to } : null);
    if (route.kind === "compress") applyPreset(route.page?.preset ?? {});
    if (route.kind === "ai") applyAiPreset(route.page?.preset ?? {});
  }, [route, setPreferred, applyPreset, applyAiPreset]);

  const onFiles = useCallback(
    (files: File[]) => {
      if (mode === "pdf") setPdfInbox(files);
      else if (mode === "compress") addToCompress(files);
      else if (mode === "ai") addToAi(files);
      else addFiles(files);
    },
    [mode, addFiles, addToCompress, addToAi],
  );
  const dragging = useDropTarget(onFiles);
  const studioPlaceholder = <PdfDropZone tool={route.kind === "pdf" ? (route.tool?.id ?? null) : null} dragging={dragging} />;
  // the reading content steps aside once files arrive, so the list stays the focus
  const showContent = mode === "pdf" || !hasItems;

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={motionFeatures} strict>
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only rounded-lg bg-surface px-3 py-2 text-sm font-medium text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60]"
        >
          Skip to content
        </a>
        <Header mode={mode} onToggleTheme={toggleTheme} onHome={() => mode === "convert" && clear()} />
        <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 pt-12 sm:px-6 sm:pt-16">
          <div className={`text-center transition-[margin] duration-300 ${hasItems && mode !== "pdf" ? "mb-8" : "mb-12"}`}>
            <h1 className="display text-balance text-ink">{meta.h1}</h1>
            <p className="mx-auto mt-4 max-w-xl text-[1rem] text-balance text-mute">{meta.lede}</p>
          </div>

          {mode === "convert" ? (
            <div className="mx-auto max-w-[46rem]">
              <Converter dragging={dragging} />
              {hydrated && !hasItems && <History />}
            </div>
          ) : mode === "compress" ? (
            <div className="mx-auto max-w-[46rem]">
              <Compressor dragging={dragging} />
            </div>
          ) : mode === "ai" ? (
            <div className="mx-auto max-w-[46rem]">
              <AiStudio dragging={dragging} />
            </div>
          ) : (
            // the studio is code-split, so prerender and hydration both show its placeholder
            hydrated ? (
              <Suspense fallback={studioPlaceholder}>
                <PdfStudio dragging={dragging} inbox={pdfInbox} onInboxTaken={() => setPdfInbox([])} initialTool={route.kind === "pdf" ? (route.tool?.id ?? null) : null} />
              </Suspense>
            ) : (
              studioPlaceholder
            )
          )}

          {showContent && (
            <>
              {route.kind === "pair" && <RelatedConversions pairs={relatedPairs(route.pair)} />}
              {route.kind === "pair" && <RelatedAi title="Clean it up with AI" pages={aiFor(categoryOf(route.pair.from))} />}
              {(route.kind === "home" || route.kind === "notfound") && (
                <>
                  <Formats />
                  <PopularConversions />
                  <CompressDirectory title="Make files smaller" />
                  <PdfDirectory title="Work with PDFs" />
                  <AiDirectory title="Clean up with AI" />
                </>
              )}
              {route.kind === "compress" && (route.page ? <HowItWorks text={route.page.how} /> : <CompressDirectory />)}
              {route.kind === "compress" && route.page && <RelatedCompress pages={relatedCompress(route.page)} />}
              {route.kind === "compress" && route.page && <RelatedAi title="Clean it up with AI" pages={aiFor(compressCategory(route.page))} />}
              {route.kind === "pdf" && (route.tool ? <HowItWorks text={route.tool.how} /> : <PdfDirectory />)}
              {route.kind === "pdf" && route.tool && <RelatedPdfTools tools={relatedPdfTools(route.tool)} />}
              {route.kind === "ai" && (route.page ? <HowItWorks text={route.page.how} /> : <AiDirectory />)}
              {route.kind === "ai" && route.page && <RelatedAi pages={relatedAi(route.page)} />}
              <Faq items={meta.faq} />
            </>
          )}
        </main>
        <Footer />
      </div>
      </LazyMotion>
    </MotionConfig>
  );
}
