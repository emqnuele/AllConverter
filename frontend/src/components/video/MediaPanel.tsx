import { AudioLines, FilePlus2, GripVertical, Plus, Trash2, Video } from "lucide-react";
import { useState } from "react";
import { useVideoStudio } from "@/state/videoStudio";
import { Section } from "../image/ImagePanels";
import { Note } from "../pdf/panels/ui";
import type { MediaLook } from "./poolMedia";
import { clock } from "./time";

/** what a pool file carries while it is dragged onto the timeline */
export const MEDIA_DRAG = "application/x-allconverter-media";

const btn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink disabled:opacity-40";

/** Every file brought into the project, ready to go on the timeline as many times as it is needed. */
export function MediaPanel({ looks, onAdd, onRecord, busy }: { looks: Record<string, MediaLook>; onAdd(): void; onRecord(): void; busy: boolean }) {
  const pool = useVideoStudio((st) => st.pool);
  const reels = useVideoStudio((st) => st.s.reels);
  const segments = useVideoStudio((st) => st.s.segments);
  const placeMedia = useVideoStudio((st) => st.placeMedia);
  const removeMedia = useVideoStudio((st) => st.removeMedia);
  const [note, setNote] = useState<string | null>(null);
  // a clip counts once per kept stretch that plays from the file
  const uses = (id: string) => segments.filter((g) => reels.some((r) => r.media === id && g.start >= r.at - 1e-6 && g.start < r.at + r.dur)).length;

  return (
    <>
      <div className="flex gap-2 pt-1">
        <button type="button" className={btn} onClick={onAdd} disabled={busy}>
          <FilePlus2 className="h-4 w-4" /> Add files
        </button>
        <button type="button" className={btn} onClick={onRecord} disabled={busy}>
          <Video className="h-4 w-4" /> Record
        </button>
      </div>
      <Note>Drag a file onto the timeline to put it where you drop it, or press + to add it at the end. Nothing is re-encoded until you export. Pictures go over the video as overlays.</Note>
      <Section title={`In this project (${pool.length})`}>
        <ul className="grid grid-cols-2 gap-2" aria-label="Media">
          {pool.map((m) => {
            const look = looks[m.id];
            const still = look?.frames[Math.floor((look.frames.length - 1) / 3)];
            const used = uses(m.id);
            return (
              <li key={m.id} className="group relative">
                <div
                  draggable={Boolean(m.info)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(MEDIA_DRAG, m.id);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  title={m.error ?? `${m.file.name}${m.info ? `, ${clock(m.info.duration, false)}` : ""}. Drag it onto the timeline.`}
                  className={`relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-sunken ring-1 ${m.error ? "ring-bad/40" : "ring-line"} ${m.info ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  {still ? <img src={still} alt="" draggable={false} className="h-full w-full object-cover" /> : m.info && !m.info.hasVideo ? <AudioLines className="h-6 w-6 text-faint" /> : null}
                  {!m.info && !m.error && <span className="absolute inset-0 animate-pulse bg-line/40" />}
                  {m.info && <GripVertical className="absolute top-1.5 left-1 h-3.5 w-3.5 text-white/80 opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />}
                  {m.info && <span className="tabular absolute right-1.5 bottom-1.5 rounded bg-black/65 px-1 text-[0.64rem] font-medium text-white">{clock(m.info.duration, false)}</span>}
                  {used > 0 && <span className="tabular absolute bottom-1.5 left-1.5 rounded bg-accent px-1 text-[0.64rem] font-semibold text-accent-ink" title={`On the timeline ${used === 1 ? "once" : `${used} times`}`}>{used}×</span>}
                </div>
                <p className={`mt-1 truncate text-[0.72rem] ${m.error ? "text-bad" : "text-ink-2"}`}>{m.error ? "Can't be read" : m.file.name}</p>
                <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                  {m.info && (
                    <button type="button" onClick={() => placeMedia(m.id, "end")} aria-label={`Add ${m.file.name} at the end`} title="Add at the end of the timeline" className="press flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-ink shadow">
                      <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNote(removeMedia(m.id) ? null : "This is the only file on the timeline. Add another before removing it, or close the project.")}
                    aria-label={`Remove ${m.file.name}`}
                    title="Remove from the project, with its clips"
                    className="press flex h-6 w-6 items-center justify-center rounded-full bg-ink text-canvas shadow"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {note && <Note tone="bad">{note}</Note>}
      </Section>
    </>
  );
}
