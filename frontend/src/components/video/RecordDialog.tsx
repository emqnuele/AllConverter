import { Circle, Focus, Mic, Square, Video, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PALETTES, fxPixels, type FxKind, type RangeEffect } from "@/engine/videoCompose";
import { chip } from "../image/ImagePanels";
import Select from "../ui/Select";
import { clock } from "./time";

/** a look picked while recording; it lands on the timeline as an effect, so the footage itself stays untouched */
export type LiveLook = Pick<RangeEffect, "kind" | "amount" | "palette" | "dither">;

const LOOKS: { id: string; label: string; look: LiveLook | null }[] = [
  { id: "none", label: "Original", look: null },
  { id: "mono", label: "Black and white", look: { kind: "mono", amount: 100 } },
  { id: "sepia", label: "Sepia", look: { kind: "sepia", amount: 85 } },
  ...PALETTES.slice(0, 4).map((p) => ({ id: `q-${p.id}`, label: p.label, look: { kind: "quantize" as FxKind, amount: 100, palette: p.id, dither: true } })),
];

/** the containers the browser records into, best first; mp4 reads back everywhere, webm is the fallback */
const MIMES = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

type Caps = MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number }; focusMode?: string[] };

export default function RecordDialog({ open, canAppend, onClose, onDone }: { open: boolean; canAppend: boolean; onClose(): void; onDone(file: File, append: boolean, look: LiveLook | null): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cam, setCam] = useState("");
  const [mic, setMic] = useState("");
  const [look, setLook] = useState("none");
  const [mirror, setMirror] = useState(true);
  const [append, setAppend] = useState(canAppend);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [caps, setCaps] = useState<Caps | null>(null);
  const [zoom, setZoom] = useState(1);
  const [focusLocked, setFocusLocked] = useState(false);
  const lookRef = useRef<LiveLook | null>(null);
  lookRef.current = LOOKS.find((l) => l.id === look)?.look ?? null;
  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => setAppend(canAppend), [canAppend, open]);

  // the camera and microphone run only while the dialog is open
  useEffect(() => {
    if (!open) return;
    let live = true;
    let got: MediaStream | null = null;
    setError(null);
    void navigator.mediaDevices
      ?.getUserMedia({ video: cam ? { deviceId: { exact: cam } } : { width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: mic ? { deviceId: { exact: mic } } : true })
      .then(async (s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop());
        got = s;
        setStream(s);
        const track = s.getVideoTracks()[0];
        const c = (track?.getCapabilities?.() ?? null) as Caps | null;
        setCaps(c);
        setZoom((track?.getSettings() as { zoom?: number } | undefined)?.zoom ?? 1);
        setFocusLocked(false);
        // device names are only given once access is granted
        const all = await navigator.mediaDevices.enumerateDevices();
        if (!live) return;
        setCams(all.filter((d) => d.kind === "videoinput"));
        setMics(all.filter((d) => d.kind === "audioinput"));
      })
      .catch(() => live && setError("The camera or microphone could not be opened. Allow access in the browser's address bar and try again."));
    if (!navigator.mediaDevices) setError("This browser can't record from a camera.");
    return () => {
      live = false;
      got?.getTracks().forEach((t) => t.stop());
      setStream(null);
    };
  }, [open, cam, mic]);

  useEffect(() => {
    const v = video.current;
    if (v && stream) {
      v.srcObject = stream;
      void v.play().catch(() => {});
    }
  }, [stream]);

  // the preview is drawn with the chosen look, at a size that keeps it smooth
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const v = video.current;
      const c = canvas.current;
      if (!v || !c || v.readyState < 2 || !v.videoWidth) return;
      const k = Math.min(1, 640 / v.videoWidth);
      const w = Math.round(v.videoWidth * k);
      const h = Math.round(v.videoHeight * k);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.save();
      if (mirrorRef.current) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(v, 0, 0, w, h);
      ctx.restore();
      const l = lookRef.current;
      if (l) {
        const img = ctx.getImageData(0, 0, w, h);
        fxPixels(img, { id: "", from: 0, to: 0, ...l });
        ctx.putImageData(img, 0, 0);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => setElapsed((performance.now() - startedAt) / 1000), 200);
    return () => clearInterval(id);
  }, [startedAt]);

  const videoTrack = () => stream?.getVideoTracks()[0];
  const applyZoom = (z: number) => {
    setZoom(z);
    void videoTrack()?.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }).catch(() => {});
  };
  const toggleFocus = () => {
    const next = !focusLocked;
    setFocusLocked(next);
    void videoTrack()?.applyConstraints({ advanced: [{ focusMode: next ? "manual" : "continuous" } as MediaTrackConstraintSet] }).catch(() => setFocusLocked(!next));
  };

  const start = () => {
    if (!stream) return;
    const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
    try {
      const r = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const type = r.mimeType || mime || "video/webm";
        const blob = new Blob(chunks.current, { type });
        chunks.current = [];
        setStartedAt(null);
        setElapsed(0);
        if (!blob.size) return setError("Nothing was recorded. Try again.");
        const ext = type.includes("mp4") ? "mp4" : "webm";
        const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
        onDone(new File([blob], `recording-${stamp}.${ext}`, { type }), append && canAppend, lookRef.current);
      };
      // a chunk a second, so a long take never sits in one huge buffer
      r.start(1000);
      recorder.current = r;
      setStartedAt(performance.now());
    } catch {
      setError("This browser can't record video.");
    }
  };

  const stop = () => {
    recorder.current?.stop();
    recorder.current = null;
  };

  const close = () => {
    if (recorder.current) {
      recorder.current.onstop = null;
      recorder.current.stop();
      recorder.current = null;
      setStartedAt(null);
    }
    onClose();
  };

  const recording = startedAt !== null;
  const zoomCap = caps?.zoom && caps.zoom.max > caps.zoom.min ? caps.zoom : null;
  const canLockFocus = Boolean(caps?.focusMode?.includes("manual") && caps.focusMode.includes("continuous"));

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => (e.preventDefault(), close())}
      aria-label="Record a clip"
      className="surface m-auto w-[min(46rem,calc(100vw-2rem))] rounded-[1.4rem] p-0 text-ink shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className="flex flex-col">
          <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
            <Video className="h-4 w-4 text-ink-2" />
            <h2 className="flex-1 text-[0.92rem] font-semibold">Record a clip</h2>
            <button type="button" onClick={close} aria-label="Close" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="relative flex aspect-video items-center justify-center bg-black">
            <video ref={video} muted playsInline className="hidden" />
            <canvas ref={canvas} className="max-h-full max-w-full" aria-label="Camera preview" role="img" />
            {recording && (
              <span className="tabular absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[0.78rem] font-semibold text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> {clock(elapsed)}
              </span>
            )}
            {error && <p className="absolute inset-x-6 text-center text-[0.86rem] text-white/85">{error}</p>}
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[0.78rem] text-ink-2">
                <Video className="h-3.5 w-3.5 shrink-0 text-faint" />
                <Select value={cam} onChange={(e) => setCam(e.target.value)} disabled={recording} aria-label="Camera" className="min-w-0 flex-1">
                  <option value="">Default camera</option>
                  {cams.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="flex items-center gap-2 text-[0.78rem] text-ink-2">
                <Mic className="h-3.5 w-3.5 shrink-0 text-faint" />
                <Select value={mic} onChange={(e) => setMic(e.target.value)} disabled={recording} aria-label="Microphone" className="min-w-0 flex-1">
                  <option value="">Default microphone</option>
                  {mics.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Microphone ${i + 1}`}
                    </option>
                  ))}
                </Select>
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setMirror((v) => !v)} aria-pressed={mirror} className={chip(mirror)}>
                  Mirror preview
                </button>
                {canLockFocus && (
                  <button type="button" onClick={toggleFocus} aria-pressed={focusLocked} className={`${chip(focusLocked)} inline-flex items-center gap-1`}>
                    <Focus className="h-3.5 w-3.5" /> Lock focus
                  </button>
                )}
              </div>
              {zoomCap && (
                <label className="flex items-center gap-2 text-[0.78rem] text-ink-2">
                  <span className="w-12 shrink-0">Zoom</span>
                  <input type="range" min={zoomCap.min} max={zoomCap.max} step={zoomCap.step || 0.1} value={zoom} onChange={(e) => applyZoom(Number(e.target.value))} onDoubleClick={() => applyZoom(zoomCap.min)} className="min-w-0 flex-1 accent-[var(--color-accent)]" aria-label="Camera zoom" />
                  <span className="tabular w-10 text-right text-faint">{zoom.toFixed(1)}×</span>
                </label>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-[0.76rem] font-medium text-ink-2">Look</p>
              <div className="grid grid-cols-2 gap-1.5">
                {LOOKS.map((l) => (
                  <button key={l.id} type="button" onClick={() => setLook(l.id)} aria-pressed={look === l.id} className={chip(look === l.id)}>
                    {l.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[0.72rem] leading-snug text-faint">The look goes on the timeline as an effect over the new clip. Remove it any time to get the original colours back.</p>
            </div>
          </div>
          <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            {canAppend && (
              <div className="flex gap-1.5" role="radiogroup" aria-label="Where the clip goes">
                <button type="button" role="radio" aria-checked={append} disabled={recording} onClick={() => setAppend(true)} className={chip(append)}>
                  Add to the end
                </button>
                <button type="button" role="radio" aria-checked={!append} disabled={recording} onClick={() => setAppend(false)} className={chip(!append)}>
                  New project
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={!stream}
              onClick={recording ? stop : start}
              className={`press ml-auto flex h-10 items-center gap-2 rounded-xl px-4 text-[0.88rem] font-semibold disabled:opacity-40 ${recording ? "bg-ink text-canvas" : "bg-red-500 text-white hover:bg-red-600"}`}
            >
              {recording ? <Square className="h-3.5 w-3.5" fill="currentColor" /> : <Circle className="h-3.5 w-3.5" fill="currentColor" />}
              {recording ? "Stop" : "Record"}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
