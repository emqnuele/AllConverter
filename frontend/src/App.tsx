import { LazyMotion, MotionConfig } from "motion/react";
import { lazy, Suspense, useCallback, useEffect, useMemo } from "react";
import { clearOpfs } from "@/engine/opfs";
import { fetchCapabilities } from "@/engine/server";
import { Link, useLegacyHashRedirect, useHydrated, usePath } from "@/lib/router";
import { useDropTarget } from "@/lib/useDropTarget";
import { useLaunchedFiles } from "@/lib/useLaunchedFiles";
import { breadcrumbs, metaFor, parseRoute, relatedPairs } from "@/seo/catalog";
import { relatedCompress } from "@/seo/compress";
import { categoryOf } from "@/engine/formats";
import { aiFor, relatedAi } from "@/seo/ai";
import { relatedPdfTools } from "@/seo/pdf";
import { IMAGE_GROUPS, imagePath, relatedImage } from "@/seo/image";
import { VIDEO_GROUPS, relatedVideo, videoPath } from "@/seo/video";
import { MOCKUP_GROUPS, mockupPath, relatedMockup } from "@/seo/mockup";
import { useMockupLaunch } from "@/state/mockupLaunch";
import MockupStart from "./components/mockup/MockupStart";
import { useImageStudio } from "@/state/imageStudio";
import { isEditableMedia, useVideoStudio } from "@/state/videoStudio";
import { applyHead } from "@/seo/head";
import { TOOLS } from "@/seo/tools";
import { utilityPage } from "@/seo/utility";
import { useAi } from "@/state/ai";
import { useCompress } from "@/state/compress";
import { usePdfInbox } from "@/state/inbox";
import { useStore } from "@/state/store";
import { PopularConversions, RelatedConversions } from "./components/Conversions";
import { CompressDirectory, HowItWorks, RelatedCompress } from "./components/compress/CompressLinks";
import Compressor from "./components/compress/Compressor";
import { AiDirectory, RelatedAi } from "./components/ai/AiLinks";
import AiStudio from "./components/ai/AiStudio";
import PdfDropZone from "./components/pdf/PdfDropZone";
import { PdfDirectory, RelatedPdfTools } from "./components/pdf/PdfLinks";
import Breadcrumbs from "./components/Breadcrumbs";
import Converter from "./components/Converter";
import CreditsPage from "./components/CreditsPage";
import LegalPage from "./components/LegalPage";
import Faq from "./components/Faq";
import Footer from "./components/Footer";
import Formats from "./components/Formats";
import Header from "./components/Header";
import History from "./components/History";
import StudioDropZone from "./components/StudioDropZone";
import { LinkDirectory, RelatedLinks } from "./components/ToolLinks";
import ToolsGrid, { MoreTools } from "./components/ToolsGrid";
import { Captions, FileArchive, Film, Globe, Images, LayoutGrid, ListChecks, QrCode } from "lucide-react";
import { sendUtilityFiles } from "./components/utility/useUtilityFiles";

/** The kind of file a compression page is about, for suggesting the AI tool that fits it. */
function compressCategory(p: { group: string; slug: string }): string {
  if (p.group === "Images") return "image";
  if (p.group !== "Video and audio") return "document";
  return /video|mp4|mov/.test(p.slug) ? "video" : "audio";
}

const PdfStudio = lazy(() => import("./components/pdf/PdfStudio"));
const ImageStudio = lazy(() => import("./components/image/ImageStudio"));
const VideoStudio = lazy(() => import("./components/video/VideoStudio"));
const MockupStudio = lazy(() => import("./components/mockup/MockupStudio"));
const UTILITY = {
  subtitles: lazy(() => import("./components/utility/SubtitleStudio")),
  archive: lazy(() => import("./components/utility/ArchiveStudio")),
  recipes: lazy(() => import("./components/utility/RecipeStudio")),
  qr: lazy(() => import("./components/utility/QrStudio")),
  favicon: lazy(() => import("./components/utility/FaviconStudio")),
  gif: lazy(() => import("./components/utility/GifStudio")),
  collage: lazy(() => import("./components/utility/CollageStudio")),
};
const UTILITY_ICON = { subtitles: Captions, archive: FileArchive, recipes: ListChecks, qr: QrCode, favicon: Globe, gif: Images, collage: LayoutGrid };
const UTILITY_DROP = {
  subtitles: "Drop subtitles, a video or a recording",
  archive: "Drop an archive to open, or files to pack",
  recipes: "Drop images to run a recipe on",
  qr: "Opening the QR code generator",
  favicon: "Opening the favicon generator",
  gif: "Drop the pictures to animate",
  collage: "Drop the photos for your collage",
};

const MAKE_DIR = [
  { title: "Make", links: (["qr", "favicon", "gif", "collage"] as const).map((id) => ({ href: utilityPage(id).path, label: utilityPage(id).h1 })) },
  { title: "Files", links: (["subtitles", "archive", "recipes"] as const).map((id) => ({ href: utilityPage(id).path, label: utilityPage(id).h1 })) },
];
const IMAGE_DIR = IMAGE_GROUPS.map((g) => ({ title: g.title, links: g.pages.map((p) => ({ href: imagePath(p), label: p.title })) }));
// the width the mockup studio opens at, so its placeholder does not jump
const STUDIO_WIDE = "min(118rem, calc(100vw - 2rem))";
const MOCKUP_DIR = MOCKUP_GROUPS.map((g) => ({ title: g.title, links: g.pages.map((p) => ({ href: mockupPath(p), label: p.title })) }));
const VIDEO_DIR = VIDEO_GROUPS.map((g) => ({ title: g.title, links: g.pages.map((p) => ({ href: videoPath(p), label: p.title })) }));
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
  const mode =
    route.kind === "pdf" || route.kind === "compress" || route.kind === "ai" || route.kind === "image" || route.kind === "video" || route.kind === "mockup" || route.kind === "tools" || route.kind === "credits" || route.kind === "legal" || route.kind === "utility" ? route.kind : "convert";
  // studios that take the full width keep the reading content below them at all times
  const studio = mode === "pdf" || mode === "image" || mode === "video" || mode === "mockup";
  const hydrated = useHydrated();

  const pdfInbox = usePdfInbox((s) => s.files);
  const setPdfInbox = usePdfInbox((s) => s.put);
  const takePdfInbox = usePdfInbox((s) => s.take);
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
  const addToImage = useImageStudio((s) => s.add);
  const applyImagePreset = useImageStudio((s) => s.applyPreset);
  const applyVideoPreset = useVideoStudio((s) => s.applyPreset);
  const imagesOpen = useImageStudio((s) => s.images.length > 0);
  const videoOpen = useVideoStudio((s) => s.file !== null);
  const mockupOpen = useMockupLaunch((s) => s.open);
  const launchMockup = useMockupLaunch((s) => s.launch);
  const mockupPreset = route.kind === "mockup" ? (route.page?.preset ?? null) : null;
  // with work open, the editor takes the screen; the heading stays for screen readers and search
  const working = (mode === "image" && imagesOpen) || (mode === "video" && videoOpen) || (mode === "mockup" && mockupOpen);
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
    if (route.kind === "image") applyImagePreset(route.page?.tool ?? null, route.page?.preset);
    if (route.kind === "video") applyVideoPreset(route.page?.tool ?? null, route.page?.preset);
  }, [route, setPreferred, applyPreset, applyAiPreset, applyImagePreset, applyVideoPreset]);

  const onFiles = useCallback(
    (files: File[]) => {
      if (mode === "pdf") setPdfInbox(files);
      else if (mode === "compress") addToCompress(files);
      else if (mode === "ai") addToAi(files);
      else if (mode === "image") addToImage(files);
      else if (mode === "utility") sendUtilityFiles(files);
      else if (mode === "mockup") {
        if (mockupOpen) window.dispatchEvent(new CustomEvent("ac-mockup-files", { detail: files }));
        else launchMockup(mockupPreset, files);
      }
      else if (mode === "video") {
        // an open project takes more files into its pool; a new one starts from the first video or sound
        if (videoOpen) window.dispatchEvent(new CustomEvent("ac-video-files", { detail: files }));
        else {
          const media = files.filter((f) => isEditableMedia(f.name));
          if (media.length) void useVideoStudio.getState().addMedia(media);
        }
      } else addFiles(files);
    },
    [mode, addFiles, addToCompress, addToAi, addToImage, videoOpen, mockupOpen, launchMockup, mockupPreset],
  );
  const dragging = useDropTarget(onFiles);
  const studioPlaceholder = <PdfDropZone tool={route.kind === "pdf" ? (route.tool?.id ?? null) : null} dragging={dragging} />;
  // the reading content steps aside once files arrive, so the list stays the focus
  const showContent = studio || mode === "tools" || !hasItems;
  // an open studio is the whole page; the prerender keeps the reading content for search engines
  const bare = working && hydrated;
  // the home page lists every family already; the other pages point to the families they are not
  const moreFrom = route.kind === "pair" ? "convert" : mode !== "convert" && mode !== "tools" && mode !== "credits" && mode !== "legal" && mode !== "utility" ? mode : null;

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
        <main id="main" className={`mx-auto w-full max-w-3xl flex-1 px-4 sm:px-6 ${working ? "pt-3" : "pt-12 sm:pt-16"}`}>
          <div className={working ? "sr-only" : `text-center transition-[margin] duration-300 ${hasItems && !studio ? "mb-8" : "mb-12"}`}>
            <Breadcrumbs trail={breadcrumbs(route)} />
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
          ) : route.kind === "utility" ? (
            (() => {
              const Tool = UTILITY[route.page.id];
              const id = route.page.id;
              // the generators open on their settings, not on a drop zone, so they wait behind a quiet card of the same size
              const placeholder =
                id === "qr" || id === "favicon" ? (
                  <div role="status" aria-label="Opening" className="surface mx-auto h-[36rem] max-w-[64rem] animate-pulse rounded-[1.6rem]" />
                ) : (
                  <StudioDropZone icon={UTILITY_ICON[id]} title={UTILITY_DROP[id]} dragging={dragging} />
                );
              return hydrated ? (
                <Suspense fallback={placeholder}>
                  <Tool dragging={dragging} />
                </Suspense>
              ) : (
                placeholder
              );
            })()
          ) : mode === "tools" ? (
            <ToolsGrid />
          ) : mode === "credits" ? (
            <CreditsPage />
          ) : route.kind === "legal" ? (
            <LegalPage doc={route.doc} />
          ) : mode === "image" ? (
            hydrated ? (
              <Suspense fallback={<StudioDropZone icon={Images} title="Drop images here" dragging={dragging} />}>
                <ImageStudio dragging={dragging} />
              </Suspense>
            ) : (
              <StudioDropZone icon={Images} title="Drop images here" dragging={dragging} />
            )
          ) : mode === "mockup" ? (
            hydrated && mockupOpen ? (
              <Suspense fallback={<div role="status" aria-label="Opening the mockup studio" className="surface h-[max(42rem,calc(100dvh-6.5rem))] animate-pulse rounded-[1.6rem]" style={{ width: STUDIO_WIDE, marginLeft: `calc((100% - ${STUDIO_WIDE}) / 2)` }} />}>
                <MockupStudio dragging={dragging} />
              </Suspense>
            ) : (
              <MockupStart page={route.kind === "mockup" ? route.page : null} dragging={dragging} />
            )
          ) : mode === "video" ? (
            hydrated ? (
              <Suspense fallback={<StudioDropZone icon={Film} title="Drop a video or a recording" dragging={dragging} />}>
                <VideoStudio dragging={dragging} />
              </Suspense>
            ) : (
              <StudioDropZone icon={Film} title="Drop a video or a recording" dragging={dragging} />
            )
          ) : (
            // the studio is code-split, so prerender and hydration both show its placeholder
            hydrated ? (
              <Suspense fallback={studioPlaceholder}>
                <PdfStudio dragging={dragging} inbox={pdfInbox} onInboxTaken={takePdfInbox} initialTool={route.kind === "pdf" ? (route.tool?.id ?? null) : null} />
              </Suspense>
            ) : (
              studioPlaceholder
            )
          )}

          {showContent && !bare && (
            <>
              {route.kind === "pair" && <RelatedConversions pairs={relatedPairs(route.pair)} />}
              {route.kind === "pair" && <RelatedAi title="Clean it up with AI" pages={aiFor(categoryOf(route.pair.from))} />}
              {(route.kind === "home" || route.kind === "notfound") && (
                <>
                  <Formats />
                  <PopularConversions />
                  <CompressDirectory title="Make files smaller" />
                  <PdfDirectory title="Work with PDFs" />
                  <LinkDirectory id="image-dir" title="Edit images" groups={IMAGE_DIR} />
                  <LinkDirectory id="video-dir" title="Edit video and audio" groups={VIDEO_DIR} />
                  <LinkDirectory id="mockup-dir" title="Make mockups" groups={MOCKUP_DIR} />
                  <LinkDirectory id="make-dir" title="Make QR codes, favicons, GIFs and collages" groups={MAKE_DIR} />
                  <AiDirectory title="Clean up with AI" />
                  <p className="mt-10 text-[0.86rem]">
                    <Link href="/tools" className="font-medium text-accent underline-offset-[3px] hover:underline">
                      Browse all {TOOLS.length} tools
                    </Link>
                  </p>
                </>
              )}
              {route.kind === "compress" && (route.page ? <HowItWorks text={route.page.how} /> : <CompressDirectory />)}
              {route.kind === "compress" && route.page && <RelatedCompress pages={relatedCompress(route.page)} />}
              {route.kind === "compress" && route.page && <RelatedAi title="Clean it up with AI" pages={aiFor(compressCategory(route.page))} />}
              {route.kind === "pdf" && (route.tool ? <HowItWorks text={route.tool.how} /> : <PdfDirectory />)}
              {route.kind === "pdf" && route.tool && <RelatedPdfTools tools={relatedPdfTools(route.tool)} />}
              {route.kind === "ai" && (route.page ? <HowItWorks text={route.page.how} /> : <AiDirectory />)}
              {route.kind === "ai" && route.page && <RelatedAi pages={relatedAi(route.page)} />}
              {route.kind === "image" && (route.page ? <HowItWorks text={route.page.how} /> : <LinkDirectory id="image-dir" title="Every image tool" groups={IMAGE_DIR} />)}
              {route.kind === "image" && route.page && (
                <RelatedLinks id="related-image" title="More image tools" links={relatedImage(route.page).map((p) => ({ href: imagePath(p), label: p.title }))} all={{ href: "/image", label: "See every image tool" }} />
              )}
              {route.kind === "image" && <RelatedAi title="Remove the background with AI" pages={aiFor("image")} />}
              {route.kind === "video" && (route.page ? <HowItWorks text={route.page.how} /> : <LinkDirectory id="video-dir" title="Every video and audio tool" groups={VIDEO_DIR} />)}
              {route.kind === "video" && route.page && (
                <RelatedLinks id="related-video" title="More video and audio tools" links={relatedVideo(route.page).map((p) => ({ href: videoPath(p), label: p.title }))} all={{ href: "/video", label: "See every video and audio tool" }} />
              )}
              {route.kind === "utility" && <HowItWorks text={route.page.how} />}
              {route.kind === "mockup" && (route.page ? <HowItWorks text={route.page.how} /> : <LinkDirectory id="mockup-dir" title="Every mockup" groups={MOCKUP_DIR} />)}
              {route.kind === "mockup" && route.page && (
                <RelatedLinks id="related-mockup" title="More mockups" links={relatedMockup(route.page).map((p) => ({ href: mockupPath(p), label: p.title }))} all={{ href: "/mockup", label: "Open the mockup generator" }} />
              )}
              {route.kind === "video" && <RelatedAi title="Clean up the sound with AI" pages={aiFor(route.page?.accepts === "audio" ? "audio" : "video")} />}
              {moreFrom && <MoreTools current={moreFrom} />}
              <Faq items={meta.faq} />
            </>
          )}
        </main>
        {!bare && <Footer />}
      </div>
      </LazyMotion>
    </MotionConfig>
  );
}
