import { Captions, Languages, Mic, Plus, Share2, Trash2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { transcribe } from "@/engine/ai";
import { whisperBytes } from "@/engine/aiModels";
import { LANGUAGES, detectLanguage, translate } from "@/engine/browserAi";
import { CAPTION_MIME, fitTo, formatCaptions, parseAny, readText, retime, srtTime, stamp, type CaptionFormat, type Cue } from "@/engine/captions";
import { categoryOf, extOf, stemOf } from "@/engine/formats";
import { WHISPER_LANGUAGES } from "@/engine/whisperLanguages";
import { download } from "@/lib/format";
import { canShare, shareFile } from "@/lib/share";
import { Field } from "../OptionsPanel";
import StudioDropZone from "../StudioDropZone";
import Segmented from "../ui/Segmented";
import { useUtilityFiles } from "./useUtilityFiles";

const ACCEPT = ".srt,.vtt,.ass,.ssa,.sbv,.txt,audio/*,video/*";
const RATES = ["23.976", "24", "25", "29.97", "30"];
const FORMATS: { value: CaptionFormat; label: string }[] = [
  { value: "srt", label: "SRT" },
  { value: "vtt", label: "VTT" },
  { value: "ass", label: "ASS" },
  { value: "sbv", label: "SBV" },
  { value: "txt", label: "Text" },
];

interface Busy {
  what: "transcribe" | "translate";
  progress: number;
  stage: string;
  ctrl: AbortController;
}

const btn = "press flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[0.82rem] font-medium text-ink-2 hover:border-faint hover:text-ink disabled:pointer-events-none disabled:opacity-40";
const primary = "press flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-[0.88rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50";

/** A time field that takes 1:02:03,450 or plain seconds, and only commits a value it can read. */
function TimeInput({ value, onChange, label }: { value: number; onChange(v: number): void; label: string }) {
  const [text, setText] = useState(srtTime(value));
  useEffect(() => setText(srtTime(value)), [value]);
  const commit = () => {
    const v = /^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : stamp(text);
    if (v === null || !Number.isFinite(v)) setText(srtTime(value));
    else onChange(v);
  };
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      aria-label={label}
      className="tabular h-7 w-[7.4rem] rounded-md border border-transparent bg-transparent px-1.5 text-[0.78rem] text-mute hover:border-line focus:border-accent focus:text-ink focus:outline-none"
    />
  );
}

export default function SubtitleStudio({ dragging }: { dragging: boolean }) {
  const [cues, setCues] = useState<Cue[]>([]);
  const [past, setPast] = useState<Cue[][]>([]);
  const [name, setName] = useState("subtitles");
  const [media, setMedia] = useState<File | null>(null);
  const [lang, setLang] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [format, setFormat] = useState<CaptionFormat>("srt");
  const [shift, setShift] = useState("0");
  const [rateFrom, setRateFrom] = useState("25");
  const [rateTo, setRateTo] = useState("23.976");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [target, setTarget] = useState("en");
  const [size, setSize] = useState<"tiny" | "base">("base");
  const [spoken, setSpoken] = useState("auto");
  const picker = useRef<HTMLInputElement>(null);

  /** every change goes through here, so each one can be undone */
  const change = useCallback((next: Cue[] | ((c: Cue[]) => Cue[])) => {
    setCues((cur) => {
      const value = typeof next === "function" ? next(cur) : next;
      if (value !== cur) setPast((p) => [...p.slice(-49), cur]);
      return value;
    });
  }, []);

  const undo = () =>
    setPast((p) => {
      if (!p.length) return p;
      setCues(p[p.length - 1]!);
      return p.slice(0, -1);
    });

  const open = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      setNote(null);
      const ext = extOf(f.name);
      const cat = categoryOf(ext);
      if (cat === "audio" || cat === "video") {
        setMedia(f);
        setName(stemOf(f.name));
        setCues([]);
        setPast([]);
        setLang(null);
        return;
      }
      const parsed = parseAny(await readText(f), ext);
      if (!parsed.length) {
        setNote(`No subtitles found in ${f.name}. SRT, WebVTT, ASS, SSA and SBV files work.`);
        return;
      }
      setMedia(null);
      setName(stemOf(f.name));
      setCues(parsed.sort((a, b) => a.start - b.start));
      setPast([]);
      setFormat(ext === "vtt" ? "srt" : "vtt");
      // a few short lines are too little to tell a language by; english is the likeliest, and the menu can change it
      void detectLanguage(parsed.slice(0, 40).map((c) => c.text).join(" ")).then((found) => {
        const l = found ?? "en";
        setLang(l);
        if (l === target) setTarget(l === "en" ? "it" : "en");
      });
    },
    [target],
  );
  useUtilityFiles(open);

  const generate = async () => {
    if (!media || busy) return;
    const ctrl = new AbortController();
    setBusy({ what: "transcribe", progress: 0, stage: "starting", ctrl });
    setNote(null);
    setCues([]);
    setPast([]);
    try {
      const r = await transcribe(
        media,
        extOf(media.name),
        { size, language: spoken, translate: false },
        (progress, stage) => setBusy((b) => b && { ...b, progress, stage }),
        ctrl.signal,
        (cue) => setCues((c) => [...c, cue]),
      );
      setLang(r.language);
      if (!r.cues.length) setNote("No speech was heard in this recording.");
      if (r.language === target) setTarget(r.language === "en" ? "it" : "en");
    } catch (e) {
      if (!ctrl.signal.aborted) setNote((e as Error).message || "The subtitles couldn't be made.");
    } finally {
      setBusy(null);
    }
  };

  const runTranslate = async () => {
    if (!cues.length || busy) return;
    const from = lang ?? "en";
    if (from === target) return setNote("The subtitles are already in that language.");
    const ctrl = new AbortController();
    setBusy({ what: "translate", progress: 0, stage: "starting", ctrl });
    setNote(null);
    const before = cues;
    try {
      // a pair without english goes through english, the way the translation models are trained
      const hop = async (texts: string[], a: string, b: string, span: [number, number]) =>
        translate(texts, a, b, {
          signal: ctrl.signal,
          onStage: (stage, p) => setBusy((x) => x && { ...x, stage, progress: span[0] + (span[1] - span[0]) * p }),
        });
      const texts = before.map((c) => c.text);
      const out = from !== "en" && target !== "en" ? await hop(await hop(texts, from, "en", [0, 0.5]), "en", target, [0.5, 1]) : await hop(texts, from, target, [0, 1]);
      change(before.map((c, i) => ({ ...c, text: out[i] ?? c.text })));
      setLang(target);
      setName((n) => `${n.replace(/\.[a-z-]{2,7}$/i, "")}.${target}`);
      setNote(`Translated ${before.length} lines. Undo brings the original back.`);
    } catch (e) {
      if (!ctrl.signal.aborted) setNote((e as Error).message || "The translation couldn't be made.");
    } finally {
      setBusy(null);
    }
  };

  const doShift = () => {
    const by = Number(shift.replace(",", "."));
    if (!Number.isFinite(by) || !by) return;
    change(retime(cues, by));
  };
  const doRate = () => {
    const a = Number(rateFrom);
    const b = Number(rateTo);
    if (a && b && a !== b) change(retime(cues, 0, a / b));
  };
  const doFit = () => {
    const a = stamp(first) ?? (first.trim() && Number.isFinite(Number(first)) ? Number(first) : null);
    const b = stamp(last) ?? (last.trim() && Number.isFinite(Number(last)) ? Number(last) : null);
    if (a === null || b === null || b <= a) return setNote("Type the right start time of the first and the last line, like 00:00:12,500.");
    change(fitTo(cues, a, b));
  };

  const output = useMemo(() => (cues.length ? new Blob([formatCaptions(cues, format)], { type: CAPTION_MIME[format] }) : null), [cues, format]);
  const fileName = `${name}.${format}`;
  const save = () => output && download(output, fileName);
  const sharable = output ? canShare(output, fileName) : false;
  const reset = () => {
    busy?.ctrl.abort();
    setCues([]);
    setPast([]);
    setMedia(null);
    setLang(null);
    setNote(null);
  };

  const input = (
    <input
      ref={picker}
      type="file"
      accept={ACCEPT}
      className="hidden"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        void open(files);
      }}
    />
  );

  if (!cues.length && !media) {
    return (
      <>
        {input}
        <StudioDropZone icon={Captions} title="Drop subtitles, a video or a recording" dragging={dragging} onPick={() => picker.current?.click()}>
          {note && <p className="mt-4 text-center text-[0.86rem] text-bad">{note}</p>}
        </StudioDropZone>
      </>
    );
  }

  const spokenName = lang ? (new Intl.DisplayNames(["en"], { type: "language" }).of(lang) ?? lang) : null;

  return (
    <div className="surface mx-auto max-w-[60rem] overflow-hidden rounded-[1.6rem]" data-testid="subtitle-studio">
      {input}
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.92rem] font-semibold text-ink">{media ? media.name : name}</p>
          <p className="tabular text-[0.78rem] text-mute" data-testid="subtitle-summary">
            {cues.length} line{cues.length === 1 ? "" : "s"}
            {spokenName ? ` · ${spokenName}` : ""}
            {cues.length ? ` · ends at ${srtTime(Math.max(...cues.map((c) => c.end))).slice(0, 8)}` : ""}
          </p>
        </div>
        <button type="button" className={btn} onClick={undo} disabled={!past.length || !!busy} aria-label="Undo">
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={btn} onClick={() => picker.current?.click()} disabled={!!busy}>
          <Plus className="h-3.5 w-3.5" />
          Open another
        </button>
        <button type="button" className={btn} onClick={reset} aria-label="Close">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid md:grid-cols-[1fr_19rem]">
        <div className="min-w-0 border-line md:border-r">
          {media && !cues.length && !busy && (
            <div className="space-y-1 p-4 sm:p-5">
              <p className="text-[0.9rem] text-ink-2">Whisper listens to the recording on your device and writes timed subtitles.</p>
              <Field label="Model" hint={`${size === "tiny" ? "Quick" : "More accurate"}; downloads about ${Math.round(whisperBytes(size) / 1e6)} MB once`} stack>
                <Segmented
                  full
                  value={size}
                  onChange={(v) => setSize(v as "tiny" | "base")}
                  options={[
                    { value: "tiny", label: "Fast" },
                    { value: "base", label: "Accurate" },
                  ]}
                />
              </Field>
              <Field label="Spoken language">
                <select value={spoken} onChange={(e) => setSpoken(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-[0.85rem] text-ink" aria-label="Spoken language">
                  <option value="auto">Detect</option>
                  {WHISPER_LANGUAGES.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <button type="button" className={`${primary} mt-3 w-full`} onClick={() => void generate()} data-testid="generate-subtitles">
                <Mic className="h-4 w-4" />
                Generate subtitles
              </button>
            </div>
          )}
          {busy && (
            <div className="flex items-center gap-2 border-b border-line px-4 py-3 sm:px-5" role="status">
              <div className="relative h-9 flex-1 overflow-hidden rounded-lg bg-sunken">
                <div className="absolute inset-y-0 left-0 bg-accent/20 transition-[width] duration-300" style={{ width: `${Math.round(busy.progress * 100)}%` }} />
                <p className="tabular relative flex h-full items-center px-3 text-[0.8rem] text-ink-2">
                  {Math.round(busy.progress * 100)}% {busy.what === "translate" ? "translating" : busy.stage}
                </p>
              </div>
              <button type="button" className={btn} onClick={() => busy.ctrl.abort()}>
                Stop
              </button>
            </div>
          )}
          {note && <p className="border-b border-line px-4 py-2.5 text-[0.84rem] text-ink-2 sm:px-5" role="status">{note}</p>}
          {cues.length > 0 && (
            <ol className="max-h-[min(64vh,40rem)] divide-y divide-line overflow-y-auto" aria-label="Subtitle lines">
              {cues.map((c, i) => (
                <li key={i} className="group flex gap-2 px-3 py-2 sm:px-4" data-testid="cue">
                  <span className="tabular w-7 shrink-0 pt-1.5 text-right text-[0.72rem] text-faint">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-0.5">
                      <TimeInput value={c.start} label={`Start of line ${i + 1}`} onChange={(v) => change((all) => all.map((x, j) => (j === i ? { ...x, start: v, end: Math.max(x.end, v + 0.1) } : x)))} />
                      <span className="text-faint">→</span>
                      <TimeInput value={c.end} label={`End of line ${i + 1}`} onChange={(v) => change((all) => all.map((x, j) => (j === i ? { ...x, end: Math.max(v, x.start + 0.1) } : x)))} />
                    </div>
                    <textarea
                      value={c.text}
                      rows={Math.min(4, c.text.split("\n").length)}
                      onChange={(e) => {
                        const text = e.target.value;
                        setCues((all) => all.map((x, j) => (j === i ? { ...x, text } : x)));
                      }}
                      onFocus={() => setPast((p) => [...p.slice(-49), cues])}
                      aria-label={`Text of line ${i + 1}`}
                      className="w-full resize-none rounded-md border border-transparent bg-transparent px-1.5 py-1 text-[0.9rem] leading-snug text-ink hover:border-line focus:border-accent focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => change((all) => all.filter((_, j) => j !== i))}
                    aria-label={`Delete line ${i + 1}`}
                    className="press mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-faint opacity-0 group-hover:opacity-100 hover:bg-sunken hover:text-ink focus:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        <aside className="divide-y divide-line px-4 sm:px-5" aria-label="Subtitle tools">
          <div className="py-3">
            <p className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Timing</p>
            <div className="mt-2 flex items-center gap-2">
              <label className="flex flex-1 items-center gap-1.5 text-[0.82rem] text-ink-2">
                Shift
                <input value={shift} onChange={(e) => setShift(e.target.value)} inputMode="decimal" aria-label="Shift by seconds" className="tabular h-8 w-16 rounded-lg border border-line bg-surface px-2 text-[0.82rem]" />s
              </label>
              <button type="button" className={btn} onClick={doShift} disabled={!cues.length || !!busy} data-testid="shift">
                Apply
              </button>
            </div>
            <p className="mt-1 text-[0.74rem] text-faint">Negative shows lines earlier, positive later.</p>
            <div className="mt-3 flex items-center gap-1.5 text-[0.82rem] text-ink-2">
              <select value={rateFrom} onChange={(e) => setRateFrom(e.target.value)} aria-label="Frame rate the subtitles were made for" className="h-8 rounded-lg border border-line bg-surface px-1.5 text-[0.8rem]">
                {RATES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <span>to</span>
              <select value={rateTo} onChange={(e) => setRateTo(e.target.value)} aria-label="Frame rate of the video" className="h-8 rounded-lg border border-line bg-surface px-1.5 text-[0.8rem]">
                {RATES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <span className="text-faint">fps</span>
              <button type="button" className={`${btn} ml-auto`} onClick={doRate} disabled={!cues.length || !!busy}>
                Apply
              </button>
            </div>
            <p className="mt-3 text-[0.78rem] text-ink-2">Or fit to the right start of the first and last line</p>
            <div className="mt-1.5 flex items-center gap-1.5">
              <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder={cues[0] ? srtTime(cues[0].start) : "00:00:01,000"} aria-label="Right start of the first line" className="tabular h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[0.78rem]" />
              <input value={last} onChange={(e) => setLast(e.target.value)} placeholder={cues.length ? srtTime(cues[cues.length - 1]!.start) : "01:30:00,000"} aria-label="Right start of the last line" className="tabular h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[0.78rem]" />
              <button type="button" className={btn} onClick={doFit} disabled={cues.length < 2 || !!busy}>
                Fit
              </button>
            </div>
          </div>

          <div className="py-3">
            <p className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Translate</p>
            <div className="mt-2 flex items-center gap-1.5">
              <select value={lang ?? ""} onChange={(e) => setLang(e.target.value || null)} aria-label="Language of the subtitles" className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-1.5 text-[0.8rem]">
                <option value="">From…</option>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
              <span className="text-faint">→</span>
              <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Translate into" className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-1.5 text-[0.8rem]">
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className={`${btn} mt-2 w-full`} onClick={() => void runTranslate()} disabled={!cues.length || !!busy || !lang} data-testid="translate">
              <Languages className="h-3.5 w-3.5" />
              Translate on this device
            </button>
          </div>

          <div className="space-y-2 py-3">
            <p className="text-[0.72rem] font-semibold tracking-wide text-faint uppercase">Save as</p>
            <Segmented full value={format} onChange={(v) => setFormat(v as CaptionFormat)} options={FORMATS} />
            <div className={`grid gap-2 ${sharable ? "grid-cols-[1fr_auto]" : ""}`}>
              <button type="button" className={primary} onClick={save} disabled={!output || !!busy} data-testid="save-subtitles">
                Save {format.toUpperCase()}
              </button>
              {sharable && (
                <button type="button" className={btn + " h-10!"} onClick={() => output && void shareFile(output, fileName, save)} aria-label="Share">
                  <Share2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
