import { useEffect, useState, type ReactNode } from "react";
import { useStudio } from "../studio";
import type { PageItem } from "../usePdfSources";

const WIDTH = 248;

/**
 * A small render of one page with the tool's result drawn over it in css,
 * so options can be judged before anything is applied.
 */
export default function PagePreview({ page, children }: { page: PageItem | undefined; children(scale: number, size: { w: number; h: number }): ReactNode }) {
  const { ws } = useStudio();
  const [view, setView] = useState<{ url: string; w: number; h: number } | null>(null);

  useEffect(() => {
    if (!page) return;
    let live = true;
    let url: string | null = null;
    void (async () => {
      const [size, canvas] = await Promise.all([ws.pageSize(page.src, page.page, page.rotate), ws.render(page.src, page.page, page.rotate, WIDTH * 2)]);
      if (!size || !canvas || !("convertToBlob" in canvas)) return;
      url = URL.createObjectURL(await canvas.convertToBlob({ type: "image/webp", quality: 0.85 }));
      if (live) setView({ url, ...size });
      else URL.revokeObjectURL(url);
    })();
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [page, ws.pageSize, ws.render]);

  if (!page) return null;
  const scale = view ? WIDTH / view.w : 0;
  return (
    <div className="flex justify-center rounded-xl bg-sunken py-4">
      <div
        className="relative overflow-hidden rounded-[3px] bg-white shadow-[0_1px_4px_rgb(16_24_40/0.18)] ring-1 ring-black/5"
        style={{ width: WIDTH, aspectRatio: view ? `${view.w} / ${view.h}` : "1 / 1.414" }}
        aria-hidden
      >
        {view ? <img src={view.url} alt="" className="absolute inset-0 h-full w-full" /> : <div className="absolute inset-0 animate-pulse bg-line/50" />}
        {view && children(scale, { w: view.w, h: view.h })}
      </div>
    </div>
  );
}
