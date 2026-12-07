import { Share2 } from "lucide-react";
import { useMemo, useState } from "react";
import { download } from "@/lib/format";
import { canShare, shareFile } from "@/lib/share";

/**
 * Sends a finished file to the system share sheet: on iOS that is the way to put a photo or a video straight into
 * Photos rather than Files, and on Android it reaches any app. Where the browser cannot share files it is not shown;
 * if sharing fails the file is saved as a download instead.
 */
export default function ShareButton({ blob, name, onSave, className }: { blob: Blob; name: string; onSave?(): void; className?: string }) {
  const sharable = useMemo(() => canShare(blob, name), [blob, name]);
  const [busy, setBusy] = useState(false);
  if (!sharable) return null;
  return (
    <button
      type="button"
      data-testid="share-result"
      disabled={busy}
      aria-label={`Share ${name}`}
      title="Share"
      onClick={async () => {
        setBusy(true);
        try {
          await shareFile(blob, name, onSave ?? (() => download(blob, name)));
        } finally {
          setBusy(false);
        }
      }}
      className={
        className ??
        "press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line text-ink-2 hover:border-faint hover:text-ink disabled:opacity-50"
      }
    >
      <Share2 className="h-3.5 w-3.5" />
    </button>
  );
}
